import mongoose from 'mongoose';
import { AdminCouponError, createAdminCoupon, getAdminCoupon, listAdminCoupons, setAdminCouponStatus, updateAdminCoupon } from '../services/adminCouponService.js';

function sendError(response, error) {
  if (error instanceof AdminCouponError) return response.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
  if (error instanceof mongoose.Error.ValidationError) return response.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Submitted coupon data is invalid.', fields: Object.fromEntries(Object.entries(error.errors).map(([field, issue]) => [field, issue.message])) } });
  if (error instanceof mongoose.Error.CastError) return response.status(400).json({ success: false, error: { code: 'INVALID_DATA', message: 'Submitted data contains an invalid value.' } });
  if (error?.code === 11000) return response.status(409).json({ success: false, error: { code: 'DUPLICATE_CODE', message: 'A coupon with this code already exists.' } });
  return response.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' } });
}
export async function listCoupons(req, res) { try { return res.json({ success: true, ...(await listAdminCoupons(req.query)) }); } catch (e) { return sendError(res, e); } }
export async function getCoupon(req, res) { try { return res.json({ success: true, coupon: await getAdminCoupon(req.params.id) }); } catch (e) { return sendError(res, e); } }
export async function createCoupon(req, res) { try { return res.status(201).json({ success: true, coupon: await createAdminCoupon(req.body) }); } catch (e) { return sendError(res, e); } }
export async function updateCoupon(req, res) { try { return res.json({ success: true, coupon: await updateAdminCoupon(req.params.id, req.body) }); } catch (e) { return sendError(res, e); } }
export async function setCouponStatus(req, res) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).length !== 1 || !Object.hasOwn(req.body, 'isActive')) return res.status(400).json({ success: false, error: { code: 'INVALID_REQUEST', message: 'Only the isActive field is accepted.' } });
  try { return res.json({ success: true, coupon: await setAdminCouponStatus(req.params.id, req.body.isActive) }); } catch (e) { return sendError(res, e); }
}
