const PIM_BASE_URL = process.env.PIM_BASE_URL || "";

interface PIMProductModel {
  id: number;
  sku: string;
  name: string;
  category: string;
  subcategory?: string;
  gender: string;
  productLine?: string;
}

interface PIMProduct {
  type?: string;
  id: number;
  colorCode?: string;
  colorName?: string;
  hexColor?: string;
  primaryImageUrl?: string;
  model?: PIMProductModel;
  // For non-variant products (direct model response)
  sku?: string;
  name?: string;
  category?: string;
  gender?: string;
  variantSku?: string;
  colorVariantCount?: number;
  variants?: PIMVariant[];
}

interface PIMVariant {
  colorCode: string;
  colorName: string;
  primaryImageUrl: string;
  images?: { url: string; type: string }[];
}

interface PIMStock {
  sku: string;
  country: string;
  inStock: boolean;
  quantity: number;
  price: number;
  currency: string;
  salePrice?: number;
}

export interface PIMProductFlattened {
  sku: string;
  variantSku?: string;
  name: string;
  category?: string;
  gender?: string;
  colorName?: string;
  primaryImageUrl?: string;
  price?: number;
  salePrice?: number;
  currency?: string;
  inStock?: boolean;
  url?: string;
}

class PIMService {
  private apiKey: string;

  constructor() {
    this.apiKey = process.env.PIM_API_KEY || "";
  }

  private async fetch<T>(endpoint: string): Promise<T> {
    if (!this.apiKey) {
      throw new Error("PIM_API_KEY is not configured");
    }

    const response = await fetch(`${PIM_BASE_URL}${endpoint}`, {
      headers: {
        "X-API-Key": this.apiKey,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`PIM API error: ${response.status} - ${errorText}`);
    }

    return response.json();
  }

  async healthCheck(): Promise<{ status: string }> {
    return this.fetch("/health");
  }

  async searchProducts(params: {
    query?: string;
    category?: string;
    gender?: string;
    status?: string;
    limit?: number;
  }): Promise<PIMProduct[]> {
    const searchParams = new URLSearchParams();
    if (params.query) searchParams.set("query", params.query);
    if (params.category) searchParams.set("category", params.category);
    if (params.gender) searchParams.set("gender", params.gender);
    if (params.status) searchParams.set("status", params.status);
    if (params.limit) searchParams.set("limit", String(params.limit));

    const queryString = searchParams.toString();
    return this.fetch(`/products${queryString ? `?${queryString}` : ""}`);
  }

  async getProductById(id: number): Promise<PIMProduct> {
    return this.fetch(`/products/${id}`);
  }

  async getProductBySku(sku: string): Promise<PIMProduct> {
    // Normalize SKU - try with both dash and underscore formats
    const normalizedSku = sku.replace(/-/g, '_');
    try {
      return await this.fetch(`/sku/${normalizedSku}`);
    } catch (error) {
      // If underscore format fails, try original format
      if (normalizedSku !== sku) {
        return this.fetch(`/sku/${sku}`);
      }
      throw error;
    }
  }

  async getStock(sku: string, country: string = "SI"): Promise<PIMStock> {
    // Normalize SKU for stock lookup
    const normalizedSku = sku.replace(/-/g, '_');
    try {
      return await this.fetch(`/stock/${normalizedSku}?country=${country}`);
    } catch (error) {
      if (normalizedSku !== sku) {
        return this.fetch(`/stock/${sku}?country=${country}`);
      }
      throw error;
    }
  }

  async getCategories(): Promise<string[]> {
    return this.fetch("/categories");
  }

  async getProductWithStock(sku: string, country: string = "SI"): Promise<PIMProductFlattened> {
    const product = await this.getProductBySku(sku);
    console.log("🔍 PIM raw product:", JSON.stringify(product, null, 2));
    const url = this.buildProductUrl(sku, country);
    
    // Handle nested model structure - PIM returns colorVariant with model object
    const model = product.model;
    const baseSku = model?.sku || product.sku || sku.split('_')[0].split('-')[0];
    const colorCode = product.colorCode || sku.split('_')[1] || sku.split('-')[1];
    const variantSku = baseSku && colorCode ? `${baseSku}_${colorCode}` : sku;
    
    const baseProduct: PIMProductFlattened = {
      sku: baseSku,
      variantSku: variantSku,
      name: model?.name || product.name || "Unknown Product",
      category: model?.category || product.category,
      gender: model?.gender || product.gender,
      colorName: product.colorName,
      primaryImageUrl: product.primaryImageUrl,
      url,
    };
    console.log("🔍 PIM flattened product:", JSON.stringify(baseProduct, null, 2));
    
    try {
      const stockSku = product.variantSku || sku;
      const stock = await this.getStock(stockSku, country);
      return {
        ...baseProduct,
        price: stock.price,
        salePrice: stock.salePrice,
        currency: stock.currency,
        inStock: stock.inStock,
      };
    } catch (error) {
      return baseProduct;
    }
  }

  async getMultipleProductsWithStock(
    skus: string[],
    country: string = "SI"
  ): Promise<PIMProductFlattened[]> {
    const results = await Promise.allSettled(
      skus.map((sku) => this.getProductWithStock(sku, country))
    );

    return results
      .filter((r): r is PromiseFulfilledResult<PIMProductFlattened> => r.status === "fulfilled")
      .map((r) => r.value);
  }

  private buildProductUrl(sku: string, country: string): string {
    const storeBaseUrl = process.env.STORE_BASE_URL || "";
    const countryDomains: Record<string, string> = {
      SI: storeBaseUrl || "https://www.example.si",
      HR: storeBaseUrl || "https://www.example.hr",
      RS: storeBaseUrl || "https://www.example.rs",
      RO: storeBaseUrl || "https://www.example.ro",
      BG: storeBaseUrl || "https://www.example.bg",
      DE: storeBaseUrl || "https://www.example.de",
      AT: storeBaseUrl || "https://www.example.at",
    };
    
    const domain = countryDomains[country] || countryDomains.SI;
    const baseSku = sku.split("_")[0];
    return `${domain}/p/${baseSku}`;
  }
}

export const pimService = new PIMService();
