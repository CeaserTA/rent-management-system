-- Migration 0014: Relax sms_configs provider_driver constraint for pluggable provider abstraction
ALTER TABLE sms_configs DROP CONSTRAINT IF EXISTS sms_configs_provider_driver_check;
ALTER TABLE sms_configs ADD CONSTRAINT sms_configs_provider_driver_check CHECK (length(trim(provider_driver)) > 0 AND length(provider_driver) <= 60);
