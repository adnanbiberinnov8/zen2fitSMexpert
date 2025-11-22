import { WebhookConfigModel, type IWebhookConfig } from "../models/WebhookConfig";

class WebhookConfigService {
  private async getOrCreateConfig(): Promise<IWebhookConfig> {
    let config = await WebhookConfigModel.findById("webhook_config");
    
    if (!config) {
      // Create default config if it doesn't exist
      config = await WebhookConfigModel.create({
        _id: "webhook_config",
        enabled: true,
        lastToggled: null,
        processedCount: 0,
        skippedCount: 0,
        updatedAt: new Date()
      });
    }
    
    return config;
  }

  async isEnabled(): Promise<boolean> {
    const config = await this.getOrCreateConfig();
    return config.enabled;
  }

  async enable(): Promise<void> {
    await WebhookConfigModel.findByIdAndUpdate(
      "webhook_config",
      { 
        enabled: true, 
        lastToggled: new Date(),
        updatedAt: new Date()
      },
      { upsert: true }
    );
  }

  async disable(): Promise<void> {
    await WebhookConfigModel.findByIdAndUpdate(
      "webhook_config",
      { 
        enabled: false, 
        lastToggled: new Date(),
        updatedAt: new Date()
      },
      { upsert: true }
    );
  }

  async toggle(): Promise<boolean> {
    const config = await this.getOrCreateConfig();
    const newStatus = !config.enabled;
    
    await WebhookConfigModel.findByIdAndUpdate(
      "webhook_config",
      { 
        enabled: newStatus, 
        lastToggled: new Date(),
        updatedAt: new Date()
      }
    );
    
    return newStatus;
  }

  async incrementProcessed(): Promise<void> {
    await WebhookConfigModel.findByIdAndUpdate(
      "webhook_config",
      { 
        $inc: { processedCount: 1 },
        updatedAt: new Date()
      },
      { upsert: true }
    );
  }

  async incrementSkipped(): Promise<void> {
    await WebhookConfigModel.findByIdAndUpdate(
      "webhook_config",
      { 
        $inc: { skippedCount: 1 },
        updatedAt: new Date()
      },
      { upsert: true }
    );
  }

  async getStatus(): Promise<IWebhookConfig> {
    return await this.getOrCreateConfig();
  }

  async resetCounters(): Promise<void> {
    await WebhookConfigModel.findByIdAndUpdate(
      "webhook_config",
      { 
        processedCount: 0,
        skippedCount: 0,
        updatedAt: new Date()
      }
    );
  }
}

export const webhookConfig = new WebhookConfigService();
