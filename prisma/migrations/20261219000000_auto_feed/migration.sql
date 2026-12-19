CREATE TABLE "ImportRun" (
  "runId" UUID PRIMARY KEY,
  "hash" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "pairs" INTEGER NOT NULL,
  "delta" INTEGER NOT NULL,
  "note" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "ImportRunChange" (
  "runId" UUID NOT NULL REFERENCES "ImportRun"("runId") ON DELETE CASCADE ON UPDATE CASCADE,
  "productId" UUID NOT NULL,
  "storeId" UUID NOT NULL,
  "before" INTEGER[] NOT NULL,
  "after" INTEGER[] NOT NULL,
  "version" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("runId", "productId", "storeId")
);
