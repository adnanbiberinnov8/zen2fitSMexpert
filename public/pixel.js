(function() {
  'use strict';
  
  var PIXEL_VERSION = '1.3.0';
  console.log('[TTCDP] Pixel version:', PIXEL_VERSION);
  
  // Prevent multiple initializations
  if (window.TTCDP && window.TTCDP._initialized) {
    return;
  }
  
  // Get configuration from script tag
  var scriptTag = document.currentScript || (function() {
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      if (scripts[i].src && scripts[i].src.indexOf('pixel.js') !== -1) {
        return scripts[i];
      }
    }
    return null;
  })();
  
  var config = {
    apiKey: scriptTag ? scriptTag.getAttribute('data-api-key') : null,
    endpoint: scriptTag ? (scriptTag.getAttribute('data-endpoint') || '') : '',
    debug: scriptTag ? scriptTag.getAttribute('data-debug') === 'true' : false
  };
  
  // Determine API endpoint
  var baseUrl = config.endpoint || (scriptTag && scriptTag.src ? 
    scriptTag.src.replace(/\/pixel\.js.*$/, '') : 
    window.location.origin);
  
  var apiEndpoint = baseUrl + '/api/pixel/orders';
  var optOutEndpoint = baseUrl + '/api/pixel/optout';
  var cartEndpoint = baseUrl + '/api/pixel/cart';
  
  // Track sent orders to prevent duplicates
  var sentOrders = {};
  var sentOptOuts = {};
  var sentCarts = {};
  
  // Logging helper
  function log() {
    if (config.debug) {
      console.log.apply(console, ['[TTCDP]'].concat(Array.prototype.slice.call(arguments)));
    }
  }
  
  function logError() {
    console.error.apply(console, ['[TTCDP Error]'].concat(Array.prototype.slice.call(arguments)));
  }
  
  // Send order data to API
  function sendOrder(orderData, callback) {
    var orderId = orderData.orderId;
    
    // Prevent duplicate submissions
    if (sentOrders[orderId]) {
      log('Order already sent:', orderId);
      if (callback) callback(null, { duplicate: true });
      return;
    }
    
    // Validate required fields
    if (!orderData.email || !orderData.orderId) {
      logError('Missing required fields: email and orderId are required');
      if (callback) callback(new Error('Missing required fields'));
      return;
    }
    
    // Helper to format address
    function formatAddress(addr) {
      if (!addr) return undefined;
      return {
        address: String(addr.address || ''),
        city: String(addr.city || ''),
        zipcode: String(addr.zipcode || ''),
        country: String(addr.country || '').toUpperCase()
      };
    }

    // Prepare payload
    var payload = {
      email: String(orderData.email).trim(),
      orderId: String(orderData.orderId),
      totalPrice: Number(orderData.totalPrice) || 0,
      discount: Number(orderData.discount) || 0,
      quantity: Number(orderData.quantity) || 1,
      currency: String(orderData.currency || 'EUR').toUpperCase(),
      country: String(orderData.country || '').toUpperCase(),
      items: Array.isArray(orderData.items) ? orderData.items.map(function(item) {
        var mappedItem = {
          sku: String(item.sku || ''),
          name: String(item.name || ''),
          price: Number(item.price) || 0,
          quantity: Number(item.quantity) || 1,
          category: item.category ? String(item.category) : undefined
        };
        if (item.discountPrice !== undefined && item.discountPrice !== null) {
          mappedItem.discountPrice = Number(item.discountPrice);
        }
        return mappedItem;
      }) : [],
      dateTime: orderData.dateTime || new Date().toISOString(),
      coupons: Array.isArray(orderData.coupons) ? orderData.coupons.map(String) : []
    };

    // Add optional shippingFee if provided
    if (orderData.shippingFee !== undefined && orderData.shippingFee !== null) {
      payload.shippingFee = Number(orderData.shippingFee);
    }

    // Add optional orderNumber if provided
    if (orderData.orderNumber) {
      payload.orderNumber = String(orderData.orderNumber);
    }

    // Add optional BBIS fields if provided
    if (orderData.bbisUserId) {
      payload.bbisUserId = String(orderData.bbisUserId);
    }
    if (orderData.bbisOrderId) {
      payload.bbisOrderId = String(orderData.bbisOrderId);
    }
    if (orderData.bbisStoreId) {
      payload.bbisStoreId = String(orderData.bbisStoreId);
    }

    // Add optional addresses if provided
    if (orderData.billingAddress) {
      payload.billingAddress = formatAddress(orderData.billingAddress);
    }
    if (orderData.shippingAddress) {
      payload.shippingAddress = formatAddress(orderData.shippingAddress);
    }
    
    log('Sending order:', payload);
    
    // Mark as sent immediately to prevent race conditions
    sentOrders[orderId] = true;
    
    // Try sendBeacon first (works even during page unload)
    if (navigator.sendBeacon && !callback) {
      var blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      var headers = config.apiKey ? { 'X-API-Key': config.apiKey } : {};
      
      // sendBeacon doesn't support custom headers, so append API key to URL
      var url = apiEndpoint + (config.apiKey ? '?apiKey=' + encodeURIComponent(config.apiKey) : '');
      
      if (navigator.sendBeacon(url, blob)) {
        log('Order sent via sendBeacon');
        return;
      }
    }
    
    // Fallback to fetch/XHR
    var headers = {
      'Content-Type': 'application/json'
    };
    
    if (config.apiKey) {
      headers['X-API-Key'] = config.apiKey;
    }
    
    if (window.fetch) {
      fetch(apiEndpoint, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(payload),
        keepalive: true,
        credentials: 'omit',
        mode: 'cors'
      })
      .then(function(response) {
        return response.json();
      })
      .then(function(data) {
        log('Order response:', data);
        if (callback) callback(null, data);
      })
      .catch(function(error) {
        logError('Failed to send order:', error);
        // Allow retry on failure
        delete sentOrders[orderId];
        if (callback) callback(error);
      });
    } else {
      // XHR fallback for older browsers
      var xhr = new XMLHttpRequest();
      xhr.open('POST', apiEndpoint, true);
      
      for (var key in headers) {
        xhr.setRequestHeader(key, headers[key]);
      }
      
      xhr.onload = function() {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            var data = JSON.parse(xhr.responseText);
            log('Order response:', data);
            if (callback) callback(null, data);
          } catch (e) {
            if (callback) callback(null, { success: true });
          }
        } else {
          logError('Server error:', xhr.status);
          delete sentOrders[orderId];
          if (callback) callback(new Error('Server error: ' + xhr.status));
        }
      };
      
      xhr.onerror = function() {
        logError('Network error');
        delete sentOrders[orderId];
        if (callback) callback(new Error('Network error'));
      };
      
      xhr.send(JSON.stringify(payload));
    }
  }
  
  // Send cart data to API
  function sendCart(cartData, callback) {
    var orderNumber = cartData.orderNumber;
    
    // Prevent duplicate submissions
    if (sentCarts[orderNumber]) {
      log('Cart already sent:', orderNumber);
      if (callback) callback(null, { duplicate: true });
      return;
    }
    
    // Validate required fields
    if (!cartData.orderNumber || !cartData.cartTotal) {
      logError('Missing required fields: orderNumber and cartTotal are required');
      if (callback) callback(new Error('Missing required fields'));
      return;
    }
    
    // Prepare payload
    var payload = {
      orderNumber: String(cartData.orderNumber),
      email: cartData.email ? String(cartData.email).trim() : undefined,
      items: Array.isArray(cartData.items) ? cartData.items.map(function(item) {
        return {
          sku: String(item.sku || ''),
          name: String(item.name || ''),
          price: Number(item.price) || 0,
          quantity: Number(item.quantity) || 1,
          category: item.category ? String(item.category) : undefined
        };
      }) : [],
      cartTotal: Number(cartData.cartTotal),
      currency: String(cartData.currency || 'EUR').toUpperCase(),
      country: cartData.country ? String(cartData.country).toUpperCase() : undefined
    };
    
    log('Sending cart:', payload);
    
    // Mark as sent immediately to prevent race conditions
    sentCarts[orderNumber] = true;
    
    // Build headers
    var headers = {
      'Content-Type': 'application/json'
    };
    
    if (config.apiKey) {
      headers['X-API-Key'] = config.apiKey;
    }
    
    if (window.fetch) {
      fetch(cartEndpoint, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(payload),
        keepalive: true,
        credentials: 'omit',
        mode: 'cors'
      })
      .then(function(response) {
        return response.json();
      })
      .then(function(data) {
        log('Cart response:', data);
        if (callback) callback(null, data);
      })
      .catch(function(error) {
        logError('Failed to send cart:', error);
        // Allow retry on failure
        delete sentCarts[orderNumber];
        if (callback) callback(error);
      });
    } else {
      // XHR fallback for older browsers
      var xhr = new XMLHttpRequest();
      xhr.open('POST', cartEndpoint, true);
      
      for (var key in headers) {
        xhr.setRequestHeader(key, headers[key]);
      }
      
      xhr.onload = function() {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            var data = JSON.parse(xhr.responseText);
            log('Cart response:', data);
            if (callback) callback(null, data);
          } catch (e) {
            if (callback) callback(null, { success: true });
          }
        } else {
          logError('Server error:', xhr.status);
          delete sentCarts[orderNumber];
          if (callback) callback(new Error('Server error: ' + xhr.status));
        }
      };
      
      xhr.onerror = function() {
        logError('Network error');
        delete sentCarts[orderNumber];
        if (callback) callback(new Error('Network error'));
      };
      
      xhr.send(JSON.stringify(payload));
    }
  }
  
  // Send opt-out data to API
  function sendOptOut(optOutData, callback) {
    var email = optOutData.email;
    
    // Prevent duplicate submissions
    if (sentOptOuts[email]) {
      log('Opt-out already sent:', email);
      if (callback) callback(null, { duplicate: true });
      return;
    }
    
    // Validate required fields
    if (!email) {
      logError('Missing required field: email is required');
      if (callback) callback(new Error('Missing required field: email'));
      return;
    }
    
    // Prepare payload
    var payload = {
      email: String(email).trim().toLowerCase(),
      country: optOutData.country ? String(optOutData.country).toUpperCase() : '',
      source: optOutData.source ? String(optOutData.source) : 'pixel'
    };
    
    log('Sending opt-out:', payload);
    
    // Mark as sent immediately to prevent race conditions
    sentOptOuts[email] = true;
    
    // Build headers
    var headers = {
      'Content-Type': 'application/json'
    };
    
    if (config.apiKey) {
      headers['X-API-Key'] = config.apiKey;
    }
    
    if (window.fetch) {
      fetch(optOutEndpoint, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(payload),
        keepalive: true,
        credentials: 'omit',
        mode: 'cors'
      })
      .then(function(response) {
        return response.json();
      })
      .then(function(data) {
        log('Opt-out response:', data);
        if (callback) callback(null, data);
      })
      .catch(function(error) {
        logError('Failed to send opt-out:', error);
        // Allow retry on failure
        delete sentOptOuts[email];
        if (callback) callback(error);
      });
    } else {
      // XHR fallback for older browsers
      var xhr = new XMLHttpRequest();
      xhr.open('POST', optOutEndpoint, true);
      
      for (var key in headers) {
        xhr.setRequestHeader(key, headers[key]);
      }
      
      xhr.onload = function() {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            var data = JSON.parse(xhr.responseText);
            log('Opt-out response:', data);
            if (callback) callback(null, data);
          } catch (e) {
            if (callback) callback(null, { success: true });
          }
        } else {
          logError('Server error:', xhr.status);
          delete sentOptOuts[email];
          if (callback) callback(new Error('Server error: ' + xhr.status));
        }
      };
      
      xhr.onerror = function() {
        logError('Network error');
        delete sentOptOuts[email];
        if (callback) callback(new Error('Network error'));
      };
      
      xhr.send(JSON.stringify(payload));
    }
  }
  
  // Process queued calls
  function processQueue() {
    if (window.TTCDP && window.TTCDP._queue) {
      var queue = window.TTCDP._queue;
      for (var i = 0; i < queue.length; i++) {
        var call = queue[i];
        if (call.method === 'trackOrder' && call.args) {
          sendOrder(call.args[0], call.args[1]);
        } else if (call.method === 'trackCart' && call.args) {
          sendCart(call.args[0], call.args[1]);
        } else if (call.method === 'optOut' && call.args) {
          sendOptOut(call.args[0], call.args[1]);
        }
      }
    }
  }
  
  // Initialize TTCDP object
  window.TTCDP = {
    _initialized: true,
    _config: config,
    _queue: window.TTCDP && window.TTCDP._queue ? window.TTCDP._queue : [],
    
    trackOrder: function(orderData, callback) {
      sendOrder(orderData, callback);
    },
    
    trackCart: function(cartData, callback) {
      sendCart(cartData, callback);
    },
    
    optOut: function(optOutData, callback) {
      sendOptOut(optOutData, callback);
    },
    
    // Debug method to check status
    status: function() {
      return {
        version: PIXEL_VERSION,
        initialized: true,
        apiKey: config.apiKey ? '***' + config.apiKey.slice(-4) : 'not set',
        endpoint: apiEndpoint,
        cartEndpoint: cartEndpoint,
        optOutEndpoint: optOutEndpoint,
        sentOrders: Object.keys(sentOrders).length,
        sentCarts: Object.keys(sentCarts).length,
        sentOptOuts: Object.keys(sentOptOuts).length
      };
    }
  };
  
  // Process any queued calls
  processQueue();
  
  log('Pixel initialized', window.TTCDP.status());
  
})();
