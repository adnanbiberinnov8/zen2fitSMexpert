import mongoose, { Schema, Document } from 'mongoose';
import type { Product as ProductType } from '@shared/schema';

export interface IProduct extends Omit<ProductType, '_id'>, Document {}

const ProductSchema: Schema = new Schema({
  productId: { type: String, required: true },
  name: { type: String, required: true },
  description: { type: String },
  category: { type: String, required: true },
  brand: { type: String },
  price: { type: Number, required: true },
  currency: { type: String, default: 'USD' },
  inStock: { type: Boolean, default: true },
  tags: [{ type: String }],
}, {
  timestamps: true,
});

ProductSchema.index({ productId: 1 });
ProductSchema.index({ category: 1 });
ProductSchema.index({ brand: 1 });

export const Product = mongoose.model<IProduct>('Product', ProductSchema);
