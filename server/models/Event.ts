import mongoose, { Schema, Document } from 'mongoose';
import type { Event as EventType } from '@shared/schema';

export interface IEvent extends Omit<EventType, '_id'>, Document {}

const EventSchema: Schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  eventType: { type: String, required: true },
  eventName: { type: String, required: true },
  properties: { type: Schema.Types.Mixed },
  timestamp: { type: Date, required: true, default: Date.now },
  sessionId: { type: String },
  source: { type: String },
});

EventSchema.index({ userId: 1, timestamp: -1 });
EventSchema.index({ eventType: 1 });
EventSchema.index({ timestamp: -1 });

export const Event = mongoose.model<IEvent>('Event', EventSchema);
