DROP INDEX `CashClosure_businessDate_staffId_key` ON `cashclosure`;

CREATE UNIQUE INDEX `CashClosure_tenantId_businessDate_storeId_staffId_key`
ON `cashclosure`(`tenantId`, `businessDate`, `storeId`, `staffId`);
