import mongoose from "mongoose";

export interface EmailImage {
  _id: string;
  filename: string;
  mimeType: string;
  data: string;
  size: number;
  createdAt: Date;
}

const EmailImageSchema = new mongoose.Schema<EmailImage>({
  _id: { type: String, required: true },
  filename: { type: String, required: true },
  mimeType: { type: String, required: true },
  data: { type: String, required: true },
  size: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now }
});

EmailImageSchema.index({ createdAt: -1 });

export const EmailImageModel = mongoose.model<EmailImage>("EmailImage", EmailImageSchema);
