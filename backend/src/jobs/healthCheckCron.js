import cron from "node-cron";
import { runHealthCheckForAllCameras } from "../services/healthCheckService.js";

let isRunning = false;

export const runHealthCheck = async () => {
  if (isRunning) return;
  isRunning = true;
  try {
    await runHealthCheckForAllCameras();
  } finally {
    isRunning = false;
  }
};

export const startHealthCheckCron = () => {
  cron.schedule("*/5 * * * *", () => {
    runHealthCheck().catch((err) => console.error("Health check cron error:", err));
  });
};
