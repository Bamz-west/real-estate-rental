-- Agency fee revenue (Havyn earns it when acting as the managing agent).
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'RevenueAgencyFee';
