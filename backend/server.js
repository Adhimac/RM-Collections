import cors from 'cors';
import './config/env.js';
import { getClientOrigin } from './config/clientOrigin.js';
import express from 'express';
import connectDatabase from './config/db.js';
import adminRoutes from './routes/adminRoutes.js';
import healthRoutes from './routes/healthRoutes.js';
import checkoutRoutes from './routes/checkoutRoutes.js';
import productRoutes from './routes/productRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import { startReservationReaper } from './services/paymentService.js';

const app = express();
const port = Number(process.env.PORT) || 4000;
const clientOrigin = getClientOrigin();

app.use(cors({ origin: clientOrigin, credentials: true }));
// Preserve the exact signed bytes before JSON parsing for Razorpay webhook verification.
app.use('/api/payments/webhook', express.raw({ type: 'application/json', limit: '256kb' }));
app.use(express.json());
app.use('/api', healthRoutes);
app.use('/api/checkout', checkoutRoutes);
app.use('/api', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);

async function startServer() {
  try {
    await connectDatabase();
    await startReservationReaper();
    app.listen(port, () => {
      console.log(`Rose Mariya API listening on port ${port}.`);
    });
  } catch (error) {
    console.error(
      `Server startup failed: MongoDB connection could not be established (${error.name}).`
    );
    process.exit(1);
  }
}

startServer();
