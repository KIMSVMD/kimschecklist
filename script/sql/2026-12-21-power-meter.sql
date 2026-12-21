-- 전력량 (power meter) table — matches powerMeterReadings in shared/schema.ts.
-- Run once with the owner key: node script/vb-apply-sql.cjs script/sql/2026-12-21-power-meter.sql
-- then: node script/vb-grant-rw.cjs   (app rw access + RLS policy)
CREATE TABLE IF NOT EXISTS public.power_meter_readings (
  id serial PRIMARY KEY,
  branch text NOT NULL,
  reading_date text NOT NULL,
  meters jsonb NOT NULL,
  staff_name text,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS power_meter_readings_branch_date_idx
  ON public.power_meter_readings (branch, reading_date);
