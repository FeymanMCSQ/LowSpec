CREATE INDEX preferences_by_label ON preferences(label, appid);
CREATE INDEX gaming_observations_by_configuration
ON gaming_observations(appid, platform, cpu_model, gpu_model, ram_mib);
