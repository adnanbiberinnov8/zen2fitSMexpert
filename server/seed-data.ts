import { User } from './models/User';
import { Event } from './models/Event';
import { Purchase } from './models/Purchase';
import { Product } from './models/Product';
import { Financial } from './models/Financial';
import { Segment } from './models/Segment';
import { connectToMongoDB } from './services/mongodb';

export async function seedDatabase() {
  try {
    await connectToMongoDB();
    
    console.log('Seeding database with sample data...');
    
    // Create sample users
    const users = await User.insertMany([
      {
        username: 'john_doe',
        email: 'john@example.com',
        firstName: 'John',
        lastName: 'Doe',
        phone: '+1-555-0123',
        dateOfBirth: new Date('1985-03-15'),
        address: {
          street: '123 Main St',
          city: 'New York',
          state: 'NY',
          zipCode: '10001',
          country: 'USA'
        },
        preferences: {
          categories: ['electronics', 'books'],
          newsletter: true,
          marketing: true
        }
      },
      {
        username: 'jane_smith',
        email: 'jane@example.com',
        firstName: 'Jane',
        lastName: 'Smith',
        phone: '+1-555-0456',
        dateOfBirth: new Date('1990-07-22'),
        address: {
          street: '456 Oak Ave',
          city: 'Los Angeles',
          state: 'CA',
          zipCode: '90210',
          country: 'USA'
        },
        preferences: {
          categories: ['fashion', 'beauty'],
          newsletter: true,
          marketing: false
        }
      },
      {
        username: 'bob_wilson',
        email: 'bob@example.com',
        firstName: 'Bob',
        lastName: 'Wilson',
        phone: '+1-555-0789',
        dateOfBirth: new Date('1982-11-08'),
        address: {
          street: '789 Pine Rd',
          city: 'Chicago',
          state: 'IL',
          zipCode: '60601',
          country: 'USA'
        },
        preferences: {
          categories: ['sports', 'outdoors'],
          newsletter: false,
          marketing: true
        }
      }
    ]);

    console.log(`Created ${users.length} users`);

    // Create sample products
    const products = await Product.insertMany([
      {
        productId: 'LAPTOP-001',
        name: 'Gaming Laptop Pro',
        description: 'High-performance gaming laptop',
        category: 'electronics',
        brand: 'TechBrand',
        price: 1299.99,
        currency: 'USD',
        inStock: true,
        tags: ['gaming', 'laptop', 'high-performance']
      },
      {
        productId: 'BOOK-001',
        name: 'JavaScript Guide',
        description: 'Complete guide to modern JavaScript',
        category: 'books',
        brand: 'CodePress',
        price: 39.99,
        currency: 'USD',
        inStock: true,
        tags: ['programming', 'javascript', 'guide']
      },
      {
        productId: 'SHIRT-001',
        name: 'Cotton T-Shirt',
        description: 'Comfortable cotton t-shirt',
        category: 'fashion',
        brand: 'FashionCo',
        price: 19.99,
        currency: 'USD',
        inStock: true,
        tags: ['clothing', 'cotton', 'casual']
      }
    ]);

    console.log(`Created ${products.length} products`);

    // Create sample purchases
    const purchases = await Purchase.insertMany([
      {
        userId: users[0]._id,
        orderId: 'ORD-2024-001',
        products: [
          {
            productId: 'LAPTOP-001',
            name: 'Gaming Laptop Pro',
            category: 'electronics',
            price: 1299.99,
            quantity: 1
          }
        ],
        totalAmount: 1299.99,
        currency: 'USD',
        status: 'completed',
        paymentMethod: 'credit_card',
        shippingAddress: {
          street: '123 Main St',
          city: 'New York',
          state: 'NY',
          zipCode: '10001',
          country: 'USA'
        },
        purchaseDate: new Date('2024-01-15')
      },
      {
        userId: users[1]._id,
        orderId: 'ORD-2024-002',
        products: [
          {
            productId: 'SHIRT-001',
            name: 'Cotton T-Shirt',
            category: 'fashion',
            price: 19.99,
            quantity: 2
          }
        ],
        totalAmount: 39.98,
        currency: 'USD',
        status: 'completed',
        paymentMethod: 'paypal',
        shippingAddress: {
          street: '456 Oak Ave',
          city: 'Los Angeles',
          state: 'CA',
          zipCode: '90210',
          country: 'USA'
        },
        purchaseDate: new Date('2024-02-20')
      },
      {
        userId: users[0]._id,
        orderId: 'ORD-2024-003',
        products: [
          {
            productId: 'BOOK-001',
            name: 'JavaScript Guide',
            category: 'books',
            price: 39.99,
            quantity: 1
          }
        ],
        totalAmount: 39.99,
        currency: 'USD',
        status: 'completed',
        paymentMethod: 'credit_card',
        shippingAddress: {
          street: '123 Main St',
          city: 'New York',
          state: 'NY',
          zipCode: '10001',
          country: 'USA'
        },
        purchaseDate: new Date('2024-03-10')
      }
    ]);

    console.log(`Created ${purchases.length} purchases`);

    // Create sample events
    const events = await Event.insertMany([
      {
        userId: users[0]._id,
        eventType: 'page_view',
        eventName: 'product_page_viewed',
        properties: {
          productId: 'LAPTOP-001',
          category: 'electronics',
          page: '/products/laptop-001'
        },
        timestamp: new Date('2024-01-14'),
        sessionId: 'sess_001',
        source: 'website'
      },
      {
        userId: users[0]._id,
        eventType: 'purchase',
        eventName: 'order_completed',
        properties: {
          orderId: 'ORD-2024-001',
          totalAmount: 1299.99,
          paymentMethod: 'credit_card'
        },
        timestamp: new Date('2024-01-15'),
        sessionId: 'sess_001',
        source: 'website'
      },
      {
        userId: users[1]._id,
        eventType: 'page_view',
        eventName: 'category_page_viewed',
        properties: {
          category: 'fashion',
          page: '/categories/fashion'
        },
        timestamp: new Date('2024-02-19'),
        sessionId: 'sess_002',
        source: 'website'
      },
      {
        userId: users[1]._id,
        eventType: 'purchase',
        eventName: 'order_completed',
        properties: {
          orderId: 'ORD-2024-002',
          totalAmount: 39.98,
          paymentMethod: 'paypal'
        },
        timestamp: new Date('2024-02-20'),
        sessionId: 'sess_002',
        source: 'website'
      }
    ]);

    console.log(`Created ${events.length} events`);

    // Create financial summaries
    const financials = await Financial.insertMany([
      {
        userId: users[0]._id,
        totalSpent: 1339.98,
        orderCount: 2,
        averageOrderValue: 669.99,
        lastPurchaseDate: new Date('2024-03-10'),
        firstPurchaseDate: new Date('2024-01-15'),
        lifetimeValue: 1339.98,
        preferredCategories: ['electronics', 'books'],
        paymentMethods: ['credit_card']
      },
      {
        userId: users[1]._id,
        totalSpent: 39.98,
        orderCount: 1,
        averageOrderValue: 39.98,
        lastPurchaseDate: new Date('2024-02-20'),
        firstPurchaseDate: new Date('2024-02-20'),
        lifetimeValue: 39.98,
        preferredCategories: ['fashion'],
        paymentMethods: ['paypal']
      },
      {
        userId: users[2]._id,
        totalSpent: 0,
        orderCount: 0,
        averageOrderValue: 0,
        lastPurchaseDate: null,
        firstPurchaseDate: null,
        lifetimeValue: 0,
        preferredCategories: [],
        paymentMethods: []
      }
    ]);

    console.log(`Created ${financials.length} financial records`);

    // Create sample segments
    const segments = await Segment.insertMany([
      {
        name: 'High Value Customers',
        description: 'Customers who have spent more than $1000',
        rules: [
          {
            field: 'totalSpent',
            operator: '>',
            value: 1000,
            logicalOperator: 'AND'
          }
        ],
        userIds: [users[0]._id],
        userCount: 1,
        isActive: true,
        lastCalculated: new Date()
      },
      {
        name: 'Electronics Enthusiasts',
        description: 'Customers interested in electronics',
        rules: [
          {
            field: 'preferences.categories',
            operator: 'contains',
            value: 'electronics',
            logicalOperator: 'AND'
          }
        ],
        userIds: [users[0]._id],
        userCount: 1,
        isActive: true,
        lastCalculated: new Date()
      },
      {
        name: 'New Customers',
        description: 'Customers with no purchases',
        rules: [
          {
            field: 'orderCount',
            operator: '=',
            value: 0,
            logicalOperator: 'AND'
          }
        ],
        userIds: [users[2]._id],
        userCount: 1,
        isActive: true,
        lastCalculated: new Date()
      }
    ]);

    console.log(`Created ${segments.length} segments`);
    console.log('Database seeding completed successfully!');
    
    return {
      users: users.length,
      products: products.length,
      purchases: purchases.length,
      events: events.length,
      financials: financials.length,
      segments: segments.length
    };
    
  } catch (error) {
    console.error('Error seeding database:', error);
    throw error;
  }
}