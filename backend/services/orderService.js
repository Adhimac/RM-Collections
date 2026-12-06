import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import Category from '../models/Category.js';
import CheckoutSession from '../models/CheckoutSession.js';
import Coupon from '../models/Coupon.js';
import Customer from '../models/Customer.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import { attachCouponReservationToOrder, calculateCouponDiscount, CouponError, reserveCouponUsage } from './couponService.js';

const ORDER_RESERVATION_MS = 15 * 60 * 1000;
const INDIA_STATES = new Set([
  'andhra pradesh',
  'arunachal pradesh',
  'assam',
  'bihar',
  'chhattisgarh',
  'goa',
  'gujarat',
  'haryana',
  'himachal pradesh',
  'jharkhand',
  'karnataka',
  'kerala',
  'madhya pradesh',
  'maharashtra',
  'manipur',
  'meghalaya',
  'mizoram',
  'nagaland',
  'odisha',
  'punjab',
  'rajasthan',
  'sikkim',
  'tamil nadu',
  'telangana',
  'tripura',
  'uttar pradesh',
  'uttarakhand',
  'west bengal',
  'andaman and nicobar islands',
  'chandigarh',
  'dadra and nagar haveli and daman and diu',
  'delhi',
  'jammu and kashmir',
  'ladakh',
  'lakshadweep',
  'puducherry',
]);
const STATE_ABBREVIATIONS = new Set([
  'ap',
  'ar',
  'as',
  'br',
  'cg',
  'ga',
  'gj',
  'hr',
  'hp',
  'jh',
  'ka',
  'kl',
  'mp',
  'mh',
  'mn',
  'ml',
  'mz',
  'nl',
  'od',
  'pb',
  'rj',
  'sk',
  'tn',
  'tg',
  'tr',
  'up',
  'uk',
  'wb',
  'an',
  'ch',
  'dd',
  'dl',
  'jk',
  'la',
  'ld',
  'py',
]);

export class OrderError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'OrderError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function assertCheckoutAuthorizationUsable(checkoutSession, now = new Date()) {
  if (!checkoutSession) {
    throw new OrderError(
      'Checkout authorization is invalid.',
      'CHECKOUT_AUTHORIZATION_INVALID',
      401
    );
  }
  if (checkoutSession.expiresAt <= now) {
    throw new OrderError(
      'Checkout authorization has expired. Restart checkout.',
      'CHECKOUT_AUTHORIZATION_EXPIRED',
      401
    );
  }
  if (checkoutSession.consumedAt) {
    throw new OrderError(
      'Checkout authorization has already created an order.',
      'CHECKOUT_AUTHORIZATION_USED',
      409
    );
  }
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function hashOrderRequest(items) {
  const canonicalItems = items.map((item) => ({
    ...item,
    size: item.size.toLowerCase(),
    colour: item.colour.toLowerCase(),
  }));
  return createHash('sha256').update(JSON.stringify(canonicalItems)).digest('hex');
}

function hashCheckoutRequest(items, couponCode) {
  const itemsFingerprint = hashOrderRequest(items);
  return couponCode ? createHash('sha256').update(`${itemsFingerprint}\n${couponCode}`).digest('hex') : itemsFingerprint;
}

function requestItemsFromOrder(order) {
  return order.items.map((item) => ({
    productId: item.product.toString(),
    quantity: item.quantity,
    variantSku: item.variantSku?.trim().toUpperCase() ?? '',
    size: item.selectedSize?.trim().toLowerCase() ?? '',
    colour: item.selectedColour?.trim().toLowerCase() ?? '',
  }));
}

function couponCodeFromOrder(order) {
  return order.couponSnapshot?.code ?? '';
}

export function parseMoneyEnvironment(name, { required = false, fallback = 0 } = {}) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') {
    if (required)
      throw new OrderError(
        `${name} is not configured. Confirm the store shipping charge before accepting orders.`,
        'CHECKOUT_CONFIGURATION_ERROR',
        503
      );
    return fallback;
  }
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(raw))
    throw new OrderError(
      `${name} must be a non-negative INR amount with at most two decimal places.`,
      'CHECKOUT_CONFIGURATION_ERROR',
      500
    );
  const value = Number(raw);
  if (!Number.isFinite(value) || value > 1_000_000_000)
    throw new OrderError(
      `${name} is outside the supported range.`,
      'CHECKOUT_CONFIGURATION_ERROR',
      500
    );
  return Math.round(value * 100);
}

export function getTotals(subtotalPaise) {
  const shippingPaise = parseMoneyEnvironment('SHIPPING_CHARGE_INR', { required: true });
  const rawBps = process.env.CHECKOUT_TAX_RATE_BPS ?? '0';
  if (!/^\d+$/.test(rawBps) || Number(rawBps) > 10000)
    throw new OrderError(
      'CHECKOUT_TAX_RATE_BPS must be an integer from 0 to 10000.',
      'CHECKOUT_CONFIGURATION_ERROR',
      500
    );
  const taxPaise = Math.round((subtotalPaise * Number(rawBps)) / 10000);
  return {
    subtotal: subtotalPaise / 100,
    discountAmount: 0,
    shippingCharge: shippingPaise / 100,
    taxAmount: taxPaise / 100,
    payableAmount: (subtotalPaise + shippingPaise + taxPaise) / 100,
  };
}

export function validateItems(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 50)
    throw new OrderError('items must contain between 1 and 50 product lines.', 'INVALID_ITEMS');
  return value.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      throw new OrderError('Each item must be an object.', 'INVALID_ITEMS');
    const allowed = new Set(['productId', 'quantity', 'variantSku', 'size', 'colour']);
    if (Object.keys(item).some((key) => !allowed.has(key)))
      throw new OrderError(
        'Items cannot include prices, totals, or unsupported fields.',
        'INVALID_ITEMS'
      );
    if (typeof item.productId !== 'string' || !mongoose.isValidObjectId(item.productId))
      throw new OrderError('Each item needs a valid productId.', 'INVALID_PRODUCT_ID');
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000)
      throw new OrderError('Item quantity must be an integer from 1 to 1000.', 'INVALID_QUANTITY');
    for (const field of ['variantSku', 'size', 'colour'])
      if (
        item[field] !== undefined &&
        (typeof item[field] !== 'string' || item[field].trim().length > 80)
      )
        throw new OrderError(`${field} must be a valid string.`, 'INVALID_VARIANT');
    return {
      productId: item.productId,
      quantity: item.quantity,
      variantSku: item.variantSku?.trim().toUpperCase() ?? '',
      size: item.size?.trim() ?? '',
      colour: item.colour?.trim() ?? '',
    };
  });
}

export function validateIndiaAddress(address) {
  const limits = {
    houseNameOrAddress: 500,
    locality: 120,
    city: 100,
    district: 100,
    state: 100,
  };
  if (
    !address ||
    Object.entries(limits).some(
      ([field, maxLength]) =>
        typeof address[field] !== 'string' ||
        !address[field].trim() ||
        address[field].trim().length > maxLength
    )
  )
    throw new OrderError('Delivery address is incomplete or invalid.', 'INVALID_DELIVERY_ADDRESS');
  if (!address || !/^\d{6}$/.test(address.pinCode))
    throw new OrderError(
      'Delivery address must have a valid six-digit Indian PIN code.',
      'INVALID_DELIVERY_ADDRESS'
    );
  const state = address.state.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!INDIA_STATES.has(state) && !STATE_ABBREVIATIONS.has(state))
    throw new OrderError(
      'Delivery is available for Indian states and union territories only.',
      'INDIA_DELIVERY_ONLY'
    );
}

function orderNumber() {
  const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  return `RM${day}${randomBytes(6).toString('hex').toUpperCase()}`;
}

async function reserveProductStock(item, session) {
  const productId = new mongoose.Types.ObjectId(item.productId);
  if (item.variantSku) {
    const variant = item;
    const reserved = await Product.findOneAndUpdate(
      {
        _id: productId,
        status: 'active',
        variants: { $elemMatch: { sku: variant.variantSku } },
        $expr: {
          $gt: [
            {
              $size: {
                $filter: {
                  input: '$variants',
                  as: 'v',
                  cond: {
                    $and: [
                      { $eq: ['$$v.sku', variant.variantSku] },
                      {
                        $gte: [
                          { $subtract: ['$$v.stock', { $ifNull: ['$$v.reservedStock', 0] }] },
                          item.quantity,
                        ],
                      },
                    ],
                  },
                },
              },
            },
            0,
          ],
        },
      },
      { $inc: { 'variants.$.reservedStock': item.quantity } },
      { new: true, session }
    );
    if (!reserved)
      throw new OrderError(
        'A selected variant is unavailable or has insufficient stock.',
        'INSUFFICIENT_STOCK',
        409
      );
  } else {
    const reserved = await Product.findOneAndUpdate(
      {
        _id: productId,
        status: 'active',
        variants: { $size: 0 },
        $expr: {
          $gte: [
            { $subtract: [{ $ifNull: ['$stock', 0] }, { $ifNull: ['$reservedStock', 0] }] },
            item.quantity,
          ],
        },
      },
      { $inc: { reservedStock: item.quantity } },
      { new: true, session }
    );
    if (!reserved)
      throw new OrderError(
        'Product is unavailable or has insufficient stock.',
        'INSUFFICIENT_STOCK',
        409
      );
  }
}

async function buildOrderItem(item, session, { checkStock = false } = {}) {
  const product = await Product.findOne({ _id: item.productId, status: 'active' }).session(session);
  if (!product)
    throw new OrderError('A selected product is unavailable.', 'PRODUCT_UNAVAILABLE', 409);
  const categoryIsActive = await Category.exists({
    _id: product.category,
    status: 'active',
  }).session(session);
  if (!categoryIsActive)
    throw new OrderError('A selected product is unavailable.', 'PRODUCT_UNAVAILABLE', 409);

  let selectedSize = item.size;
  let selectedColour = item.colour;
  let variantSku = '';
  let sku = product.sku;
  if (product.variants.length) {
    if (!item.variantSku)
      throw new OrderError('Select a valid product variant.', 'VARIANT_REQUIRED');
    const variant = product.variants.find((entry) => entry.sku.toUpperCase() === item.variantSku);
    if (!variant)
      throw new OrderError('Selected product variant does not exist.', 'INVALID_VARIANT');
    if (
      (selectedSize && selectedSize.toLowerCase() !== (variant.size ?? '').toLowerCase()) ||
      (selectedColour && selectedColour.toLowerCase() !== (variant.colour ?? '').toLowerCase())
    )
      throw new OrderError(
        'Selected size or colour does not match the product variant.',
        'INVALID_VARIANT'
      );
    selectedSize = variant.size ?? '';
    selectedColour = variant.colour ?? '';
    variantSku = variant.sku;
    sku = variant.sku;
    if (checkStock && variant.stock - (variant.reservedStock ?? 0) < item.quantity)
      throw new OrderError('A selected variant is unavailable or has insufficient stock.', 'INSUFFICIENT_STOCK', 409);
  } else {
    if (item.variantSku)
      throw new OrderError('This product does not have variants.', 'INVALID_VARIANT');
    if (
      (product.sizes.length && !selectedSize) ||
      (selectedSize &&
        !product.sizes.some((size) => size.toLowerCase() === selectedSize.toLowerCase()))
    )
      throw new OrderError('Selected size is not available for this product.', 'INVALID_VARIANT');
    if (
      (product.colours.length && !selectedColour) ||
      (selectedColour &&
        !product.colours.some(
          (colour) => colour.name.toLowerCase() === selectedColour.toLowerCase()
        ))
    )
      throw new OrderError('Selected colour is not available for this product.', 'INVALID_VARIANT');
    if (checkStock && product.stock - (product.reservedStock ?? 0) < item.quantity)
      throw new OrderError('Product is unavailable or has insufficient stock.', 'INSUFFICIENT_STOCK', 409);
  }
  if (!Number.isFinite(product.price) || product.price < 0)
    throw new OrderError('A product price is invalid.', 'INVALID_PRODUCT_PRICE', 409);
  const unitPricePaise = Math.round(product.price * 100);
  if (!Number.isSafeInteger(unitPricePaise))
    throw new OrderError(
      'A product price is outside the supported range.',
      'INVALID_PRODUCT_PRICE',
      409
    );
  return {
    product: product._id,
    productName: product.name,
    sku,
    image: product.images[0]?.url ?? '',
    selectedSize,
    selectedColour,
    quantity: item.quantity,
    unitPrice: unitPricePaise / 100,
    variantSku,
  };
}

export async function buildCheckoutPreviewItems(items, session) {
  const cleanItems = validateItems(items);
  const result = [];
  for (const item of cleanItems) result.push(await buildOrderItem(item, session, { checkStock: true }));
  return result;
}

export function getPaymentOutcome(order, now = new Date()) {
  if (order.status === 'refund_pending') return 'refund_pending';
  if (order.paymentStatus === 'paid') {
    return ['confirmed', 'processing', 'shipped', 'delivered'].includes(order.status)
      ? 'confirmed'
      : 'refund_pending';
  }
  if (order.status === 'cancelled') return 'non_payable';
  if (order.status === 'payment_failed' || order.paymentStatus === 'failed') return 'failed';
  if (order.status === 'pending_payment' && order.reservationExpiresAt <= now) return 'non_payable';
  if (order.status === 'pending_payment' && order.paymentStatus === 'initiated') return 'pending';
  if (order.status === 'pending_payment') return 'awaiting_payment';
  return 'non_payable';
}

function serializeOrder(order) {
  const customerSnapshot = order.customerSnapshot ?? {};
  const couponSnapshot = order.couponSnapshot?.toObject?.() ?? order.couponSnapshot;
  const now = new Date();
  const paymentOutcome = getPaymentOutcome(order, now);
  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    customer: {
      name: customerSnapshot.name,
      mobileNumber: customerSnapshot.mobileNumber ?? customerSnapshot.verifiedMobile ?? '',
      mobileVerified: Boolean(customerSnapshot.verifiedMobile && !customerSnapshot.mobileNumber),
      ...(customerSnapshot.email ? { email: customerSnapshot.email } : {}),
    },
    deliveryAddress: order.deliveryAddress,
    items: order.items.map((item) => ({
      productId: item.product.toString(),
      name: item.productName,
      sku: item.sku,
      image: item.image,
      size: item.selectedSize,
      colour: item.selectedColour,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })),
    subtotal: order.subtotal,
    discountAmount: order.discountAmount,
    ...(couponSnapshot ? {
      coupon: {
        code: couponSnapshot.code,
        discountType: couponSnapshot.discountType,
        discountValue: couponSnapshot.discountValue,
        applicableTo: couponSnapshot.applicableTo,
        applicableProducts: (couponSnapshot.applicableProducts ?? []).map(String),
        minimumOrderValue: couponSnapshot.minimumOrderValue,
        ...(couponSnapshot.maximumDiscountAmount == null ? {} : { maximumDiscountAmount: couponSnapshot.maximumDiscountAmount }),
        revision: couponSnapshot.revision,
        reservationId: order.couponReservation?.toString(),
      },
    } : {}),
    shippingCharge: order.shippingCharge,
    taxAmount: order.taxAmount,
    payableAmount: order.payableAmount,
    currency: order.currency,
    paymentStatus: order.paymentStatus,
    status: order.status,
    paymentOutcome,
    canPay:
      paymentOutcome === 'awaiting_payment' &&
      order.status === 'pending_payment' &&
      order.reservationExpiresAt > now,
    accessExpiresAt: order.orderAccessTokenExpiresAt,
    reservationExpiresAt: order.reservationExpiresAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

export async function createPendingOrder(input) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !['checkoutAuthorization', 'items', 'couponCode'].includes(key))
  )
    throw new OrderError('Only checkoutAuthorization, items, and optional couponCode are accepted.', 'INVALID_REQUEST');
  const { checkoutAuthorization, items } = input;
  let couponCode = '';
  if (input.couponCode !== undefined && input.couponCode !== null && input.couponCode !== '') {
    if (typeof input.couponCode !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(input.couponCode.trim()))
      throw new CouponError('Enter a valid coupon code.', 'INVALID_COUPON_CODE');
    couponCode = input.couponCode.trim().toUpperCase();
  }
  if (
    typeof checkoutAuthorization !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(checkoutAuthorization)
  )
    throw new OrderError(
      'A valid checkout authorization is required.',
      'CHECKOUT_AUTHORIZATION_REQUIRED',
      401
    );
  const cleanItems = validateItems(items);
  const requestFingerprint = hashCheckoutRequest(cleanItems, couponCode);
  const session = await mongoose.startSession();
  let created;
  let replayed = false;
  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const tokenHash = hashToken(checkoutAuthorization);
      const checkoutSession = await CheckoutSession.findOne({ tokenHash })
        .select('+tokenHash +orderRequestFingerprint')
        .session(session);
      if (checkoutSession?.consumedAt || checkoutSession?.order) {
        if (checkoutSession.expiresAt <= now)
          throw new OrderError(
            'Checkout authorization has expired. Restart checkout.',
            'CHECKOUT_AUTHORIZATION_EXPIRED',
            401
          );
        const existingOrder = checkoutSession.order
          ? await Order.findById(checkoutSession.order).session(session)
          : null;
        if (!existingOrder)
          throw new OrderError(
            'Checkout authorization has already created an order.',
            'CHECKOUT_AUTHORIZATION_USED',
            409
          );
        const persistedFingerprint = checkoutSession.orderRequestFingerprint ??
          hashCheckoutRequest(requestItemsFromOrder(existingOrder), couponCodeFromOrder(existingOrder));
        if (persistedFingerprint !== requestFingerprint)
          throw new OrderError(
            'This checkout authorization was already used for a different request.',
            'IDEMPOTENCY_KEY_REUSED',
            409
          );
        if (!checkoutSession.orderRequestFingerprint) {
          checkoutSession.orderRequestFingerprint = persistedFingerprint;
          await checkoutSession.save({ session });
        }
        created = serializeOrder(existingOrder);
        replayed = true;
        return;
      }
      assertCheckoutAuthorizationUsable(checkoutSession, now);
      let customer = null;
      let address;
      let customerSnapshot;
      if (checkoutSession.guestDetails?.mobileNumber) {
        address = checkoutSession.guestDetails.deliveryAddress;
        validateIndiaAddress(address);
        customerSnapshot = {
          name: checkoutSession.guestDetails.name,
          mobileNumber: checkoutSession.guestDetails.mobileNumber,
          ...(checkoutSession.guestDetails.email
            ? { email: checkoutSession.guestDetails.email }
            : {}),
        };
      } else if (checkoutSession.customer && checkoutSession.addressId) {
        // Keep already-issued legacy authorizations valid until their normal expiry.
        customer = await Customer.findOne({
          _id: checkoutSession.customer,
          mobileNumber: checkoutSession.mobileNumber,
          accountStatus: 'active',
        }).session(session);
        address = customer?.deliveryAddresses.id(checkoutSession.addressId);
        if (!customer || !address)
          throw new OrderError(
            'Checkout profile is unavailable.',
            'CHECKOUT_PROFILE_UNAVAILABLE',
            401
          );
        validateIndiaAddress(address);
        customerSnapshot = {
          name: customer.fullName,
          verifiedMobile: checkoutSession.mobileNumber,
        };
      } else {
        throw new OrderError(
          'Checkout authorization details are unavailable.',
          'CHECKOUT_PROFILE_UNAVAILABLE',
          401
        );
      }

      const orderItems = [];
      for (const item of cleanItems) orderItems.push(await buildOrderItem(item, session));
      const grouped = new Map();
      for (const item of orderItems) {
        const key = `${item.product}:${item.variantSku}`;
        const prior = grouped.get(key);
        if (prior) prior.quantity += item.quantity;
        else
          grouped.set(key, {
            productId: item.product.toString(),
            variantSku: item.variantSku,
            quantity: item.quantity,
          });
      }
      for (const reservation of grouped.values()) await reserveProductStock(reservation, session);

      const subtotalPaise = orderItems.reduce(
        (sum, item) => sum + Math.round(item.unitPrice * 100) * item.quantity,
        0
      );
      if (!Number.isSafeInteger(subtotalPaise))
        throw new OrderError('Order total is outside the supported range.', 'INVALID_ORDER_TOTAL');
      const totals = getTotals(subtotalPaise);
      let payablePaise = Math.round(totals.payableAmount * 100);
      let discountAmount = 0;
      let coupon = null;
      let discountTerms = null;
      if (couponCode) {
        coupon = await Coupon.findOne({ code: couponCode }).session(session);
        if (!coupon) throw new CouponError('This coupon code was not found.', 'COUPON_NOT_FOUND', 404);
        const verifiedCustomerId = customer?._id ?? null;
        const discount = calculateCouponDiscount(coupon, orderItems.map((item) => ({
          productId: item.product,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
        })), { now, verifiedCustomerId });
        const eligibleProducts = new Set((coupon.applicableProducts ?? []).map(String));
        if (coupon.applicableTo === 'selected_products' && !orderItems.some((item) => eligibleProducts.has(String(item.product))))
          throw new CouponError('This coupon does not apply to the products in your cart.', 'COUPON_NOT_APPLICABLE', 409);
        discountAmount = discount.discountAmount;
        payablePaise -= Math.round(discountAmount * 100);
        discountTerms = {
          code: coupon.code,
          discountType: coupon.discountType,
          discountValue: coupon.discountValue,
          applicableTo: coupon.applicableTo,
          applicableProducts: coupon.applicableProducts ?? [],
          minimumOrderValue: coupon.minimumOrderValue,
          ...(coupon.maximumDiscountAmount == null ? {} : { maximumDiscountAmount: coupon.maximumDiscountAmount }),
          revision: coupon.revision,
        };
      }
      if (payablePaise <= 0)
        throw new OrderError(
          'Order payable amount must be greater than zero.',
          'INVALID_ORDER_TOTAL'
        );
      const reservationExpiresAt = new Date(now.getTime() + ORDER_RESERVATION_MS);
      const orderId = new mongoose.Types.ObjectId();
      const [order] = await Order.create(
        [
          {
            _id: orderId,
            orderNumber: orderNumber(),
            ...(customer ? { customer: customer._id } : {}),
            checkoutSession: checkoutSession._id,
            orderAccessTokenHash: tokenHash,
            orderAccessTokenExpiresAt: checkoutSession.expiresAt,
            customerSnapshot,
            deliveryAddress: {
              houseNameOrAddress: address.houseNameOrAddress,
              locality: address.locality,
              city: address.city,
              district: address.district,
              state: address.state,
              pinCode: address.pinCode,
              label: address.label ?? '',
              countryCode: 'IN',
            },
            items: orderItems,
            ...totals,
            discountAmount,
            payableAmount: payablePaise / 100,
            ...(discountTerms ? { couponSnapshot: discountTerms } : {}),
            currency: 'INR',
            paymentStatus: 'pending',
            status: 'pending_payment',
            reservationExpiresAt,
          },
        ],
        { session }
      );
      if (coupon) {
        const { redemption } = await reserveCouponUsage(coupon._id, {
          session,
          checkoutSessionId: checkoutSession._id,
          checkoutKey: String(checkoutSession._id),
          orderId: order._id,
          reservationExpiresAt,
          discountAmount,
          verifiedCustomerId: customer?._id ?? null,
          now,
        });
        const attached = await attachCouponReservationToOrder(redemption._id, order._id, { session });
        order.couponReservation = attached._id;
        await order.save({ session });
      }
      checkoutSession.consumedAt = now;
      checkoutSession.order = order._id;
      checkoutSession.orderRequestFingerprint = requestFingerprint;
      await checkoutSession.save({ session });
      created = serializeOrder(order);
    });
  } finally {
    await session.endSession();
  }
  return { order: created, replayed };
}

export async function findAuthorizedOrderDocument(orderNumberValue, accessToken, options = {}) {
  if (typeof orderNumberValue !== 'string' || !/^RM\d{8}[A-F0-9]{12}$/.test(orderNumberValue))
    throw new OrderError('Order was not found.', 'ORDER_NOT_FOUND', 404);
  if (typeof accessToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(accessToken))
    throw new OrderError('Order authorization is required.', 'ORDER_AUTHORIZATION_REQUIRED', 401);
  let query = Order.findOne({
    orderNumber: orderNumberValue,
    orderAccessTokenHash: hashToken(accessToken),
    orderAccessTokenExpiresAt: { $gt: new Date() },
  }).select('+orderAccessTokenHash +paymentInitializationToken +paymentInitializationExpiresAt');
  if (options.session) query = query.session(options.session);
  const order = await query;
  if (!order) throw new OrderError('Order was not found.', 'ORDER_NOT_FOUND', 404);
  return order;
}

export async function getAuthorizedOrder(orderNumberValue, accessToken) {
  const order = await findAuthorizedOrderDocument(orderNumberValue, accessToken);
  return serializeOrder(order);
}

export function orderReservationDurationMs() {
  return ORDER_RESERVATION_MS;
}
export { serializeOrder };
