export function getPaymentStatusPresentation(order) {
  switch (order?.paymentOutcome) {
    case 'confirmed':
      return {
        title: 'Order confirmed',
        message: 'Payment was verified and your order is confirmed.',
      };
    case 'refund_pending':
      return {
        title: 'Payment received; order not confirmed',
        message:
          'Payment was received, but order fulfillment is not confirmed. Refund handling is required.',
      };
    case 'pending':
      return {
        title: 'Payment verification pending',
        message:
          'Razorpay has not yet confirmed the final payment status. Check again before starting another checkout.',
      };
    case 'failed':
      return {
        title: 'Payment failed',
        message: 'The server reports that payment failed. This order cannot be paid again.',
      };
    case 'non_payable':
      return {
        title: 'Order is no longer payable',
        message: 'This order is cancelled or its payment reservation has expired.',
      };
    default:
      return {
        title: 'Ready for payment',
        message: 'Your order is awaiting online payment.',
      };
  }
}

export function shouldClearCartForOrder(order, isBuyNow) {
  return !isBuyNow && order?.paymentOutcome === 'confirmed';
}
