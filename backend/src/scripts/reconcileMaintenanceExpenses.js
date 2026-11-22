import path from 'path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import MaintenanceLog from '../models/MaintenanceLog.js';
import Expense from '../models/Expense.js';

dotenv.config({ path: path.resolve(process.cwd(), 'backend/.env') });

const isApplyMode = process.argv.includes('--apply');

/**
 * Historical Maintenance-to-Expense Reconciliation Utility.
 * Runs in DRY-RUN mode by default; pass `--apply` explicitly to persist missing expenses.
 * Never overwrites existing expenses or silently reclassifies ambiguous legacy records.
 */
const runReconciliation = async () => {
  if (!process.env.MONGO_URI) {
    console.error('ERROR: MONGO_URI is not configured.');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Connected to MongoDB. Mode: ${isApplyMode ? 'APPLY' : 'DRY-RUN'}`);

  const eligibleLogs = await MaintenanceLog.find({
    status: { $in: ['Completed', 'Cancelled'] },
    cost: { $gt: 0 }
  }).lean();

  const summary = {
    totalEligible: eligibleLogs.length,
    alreadyLinked: 0,
    ambiguousFlagged: 0,
    missingSync: 0,
    created: 0
  };

  for (const log of eligibleLogs) {
    const linked = await Expense.findOne({
      sourceType: 'Maintenance',
      sourceId: log._id
    }).lean();

    if (linked) {
      summary.alreadyLinked += 1;
      continue;
    }

    // Check for ambiguous legacy Maintenance expenses lacking source metadata
    const ambiguousLegacy = await Expense.findOne({
      vehicle: log.vehicle,
      category: 'Maintenance',
      sourceType: null
    }).lean();

    if (ambiguousLegacy) {
      summary.ambiguousFlagged += 1;
      console.log(
        `[FLAGGED] MaintenanceLog ${log._id} has ambiguous legacy Maintenance Expense ${ambiguousLegacy._id}; manual review required.`
      );
      continue;
    }

    summary.missingSync += 1;
    const recognitionDate = log.completionDate || log.cancelledAt || log.updatedAt || log.startDate;
    const roundedAmount = Math.round(log.cost * 100) / 100;
    const description = `${log.maintenanceType}: ${log.description}`.trim().slice(0, 500);

    if (isApplyMode) {
      await Expense.create({
        vehicle: log.vehicle,
        trip: null,
        category: 'Maintenance',
        amount: roundedAmount,
        description,
        date: recognitionDate,
        sourceType: 'Maintenance',
        sourceId: log._id
      });
      summary.created += 1;
      console.log(`[CREATED] Expense for MaintenanceLog ${log._id} (${roundedAmount} INR)`);
    } else {
      console.log(
        `[DRY-RUN] Would create Expense for MaintenanceLog ${log._id} (${roundedAmount} INR, date: ${new Date(recognitionDate).toISOString()})`
      );
    }
  }

  console.log('Reconciliation Summary:', JSON.stringify(summary, null, 2));
  await mongoose.disconnect();
};

runReconciliation().catch(async (err) => {
  console.error('Reconciliation failed:', err.message);
  if (mongoose.connection.readyState === 1) {
    await mongoose.disconnect();
  }
  process.exit(1);
});
