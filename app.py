from flask import Flask, render_template, request, jsonify, redirect, url_for, abort
import json
import os
import requests # For Telegram
from datetime import datetime
import threading
import time
from flask import Response
from pymongo import MongoClient

try:
    from watchdog.observers import Observer
    from watchdog.events import FileSystemEventHandler
    WATCHDOG_AVAILABLE = True
except Exception:
    WATCHDOG_AVAILABLE = False

    class FileSystemEventHandler:
        pass

app = Flask(__name__)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 60 * 60 * 24 * 7


@app.after_request
def add_cache_headers(response):
    """Cache static assets aggressively to speed up repeat visits."""
    if request.path.startswith('/static/'):
        response.cache_control.public = True
        response.cache_control.max_age = 60 * 60 * 24 * 7
    return response

@app.route("/favicon.ico")
def favicon():
    return app.send_static_file("favicon.ico")


@app.route("/robots.txt")
def robots():
    content = """User-agent: *
Allow: /

# Disallow admin/API endpoints from indexing
Disallow: /api/
Disallow: /health

Sitemap: https://www.axflo.in/sitemap.xml
"""
    return Response(content, mimetype="text/plain")


@app.route("/sitemap.xml")
def sitemap():
    today = datetime.utcnow().strftime("%Y-%m-%d")
    pages = []

    # Core pages
    pages.append({"url": "https://www.axflo.in/",                    "priority": "1.0", "changefreq": "weekly"})
    pages.append({"url": "https://www.axflo.in/products",             "priority": "0.9", "changefreq": "weekly"})
    pages.append({"url": "https://www.axflo.in/catalogue",            "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.axflo.in/product-compare",      "priority": "0.6", "changefreq": "monthly"})
    pages.append({"url": "https://www.axflo.in/pump-finder",          "priority": "0.7", "changefreq": "monthly"})
    pages.append({"url": "https://www.axflo.in/about",                "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.axflo.in/contact",              "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.axflo.in/request-quote",        "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.axflo.in/events",               "priority": "0.7", "changefreq": "weekly"})
    pages.append({"url": "https://www.axflo.in/industries",           "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.axflo.in/resources",            "priority": "0.7", "changefreq": "monthly"})
    pages.append({"url": "https://www.axflo.in/privacy-policy",       "priority": "0.3", "changefreq": "yearly"})
    pages.append({"url": "https://www.axflo.in/terms-of-service",     "priority": "0.3", "changefreq": "yearly"})

    # Industry detail pages
    industry_slugs = ["chemical-processing", "pharmaceuticals", "food-and-beverage", "paint-and-coatings", "mining"]
    for slug in industry_slugs:
        pages.append({"url": f"https://www.axflo.in/industries/{slug}", "priority": "0.7", "changefreq": "monthly"})

    # Dynamic product pages
    products = load_products()
    for product in products:
        if product.get("id"):
            pages.append({
                "url": f"https://www.axflo.in/product/{product['id']}",
                "priority": "0.8",
                "changefreq": "monthly"
            })

    # Dynamic event pages
    events = load_events()
    for event in events:
        if event.get("id"):
            pages.append({
                "url": f"https://www.axflo.in/event/{event['id']}",
                "priority": "0.6",
                "changefreq": "weekly"
            })

    xml = ['<?xml version="1.0" encoding="UTF-8"?>']
    xml.append('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    for page in pages:
        xml.append(f"""  <url>
    <loc>{page['url']}</loc>
    <lastmod>{today}</lastmod>
    <changefreq>{page['changefreq']}</changefreq>
    <priority>{page['priority']}</priority>
  </url>""")
    xml.append('</urlset>')

    return Response("\n".join(xml), mimetype="application/xml")


# Disable template caching for development
app.config['TEMPLATES_AUTO_RELOAD'] = True
app.jinja_env.auto_reload = True

# --- MongoDB Configuration ---
MONGODB_URI = os.environ.get('MONGODB_URI', '').strip()
MONGODB_DB = os.environ.get('MONGODB_DB', 'axflo')

mongo_client = MongoClient(MONGODB_URI) if MONGODB_URI else None


def get_mongo_db():
    if mongo_client is None:
        return None
    return mongo_client[MONGODB_DB]

# --- Helper Functions ---

# Global variables to cache data
_products_cache = None
_events_cache = None
_cache_lock = threading.Lock()

class DataFileHandler(FileSystemEventHandler):
    """Handles file system events for data JSON files"""
    
    def on_modified(self, event):
        if not event.is_directory:
            global _products_cache, _events_cache
            
            if event.src_path.endswith('products.json'):
                print(f"Products file modified: {event.src_path}")
                with _cache_lock:
                    _products_cache = None
                print("Products cache cleared - will reload on next request")
                
            elif event.src_path.endswith('events.json'):
                print(f"Events file modified: {event.src_path}")
                with _cache_lock:
                    _events_cache = None
                print("Events cache cleared - will reload on next request")

def start_file_watcher():
    """Start watching the data JSON files for changes"""
    if not WATCHDOG_AVAILABLE:
        print("Watchdog is not available. File watcher disabled.")
        return None

    event_handler = DataFileHandler()
    observer = Observer()
    
    # Watch the data directory
    data_dir = os.path.join(BASE_DIR, 'data')
    if os.path.exists(data_dir):
        observer.schedule(event_handler, data_dir, recursive=False)
        observer.start()
        print(f"Started watching {data_dir} for JSON file changes")
        return observer
    else:
        print(f"Warning: Data directory {data_dir} not found")
        return None

def load_products():
    """Loads product data from the JSON file with caching."""
    global _products_cache
    
    with _cache_lock:
        if _products_cache is not None:
            return _products_cache
    
    try:
        products_path = os.path.join(BASE_DIR, "data", "products.json")
        with open(products_path, "r", encoding="utf-8") as f:
            products = json.load(f)
        
        with _cache_lock:
            _products_cache = products
            
        print(f"Loaded {len(products)} products from JSON file")
        return products
    except FileNotFoundError:
        print("ERROR: data/products.json not found.")
        return []
    except json.JSONDecodeError as e:
        print(f"ERROR: data/products.json contains invalid JSON: {e}")
        return []

def load_catalogue():
    """Loads the verified catalogue index and source-page references."""
    catalogue_path = os.path.join(BASE_DIR, "data", "catalogue.json")
    try:
        with open(catalogue_path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError) as e:
        print(f"ERROR: catalogue index unavailable: {e}")
        return {
            "title": "Axflo AODD Product Catalogue",
            "page_count": 23,
            "sections": [],
            "families": [],
            "accessories": [],
            "wear_part_materials": []
        }

def load_events():
    """Loads event data from the JSON file with caching."""
    global _events_cache
    
    with _cache_lock:
        if _events_cache is not None:
            return _events_cache
    
    try:
        events_path = os.path.join(BASE_DIR, "data", "events.json")
        with open(events_path, "r", encoding="utf-8") as f:
            events = json.load(f)
        
        with _cache_lock:
            _events_cache = events
            
        print(f"Loaded {len(events)} events from JSON file")
        return events
    except FileNotFoundError:
        print("ERROR: data/events.json not found.")
        return []
    except json.JSONDecodeError as e:
        print(f"ERROR: data/events.json contains invalid JSON: {e}")
        return []

def get_product_by_id(product_id):
    """Finds a single product by its ID."""
    products = load_products()
    for product in products:
        if product.get("id") is not None and int(product.get("id")) == product_id:
            return product
    return None

def get_event_by_id(event_id):
    """Finds a single event by its ID."""
    events = load_events()
    for event in events:
        if event.get("id") is not None and int(event.get("id")) == event_id:
            # Handle backward compatibility for image field
            if "image" in event and "featured_image" not in event:
                event["featured_image"] = event["image"]
            return event
    return None

# --- Telegram Notification Function ---
def send_telegram_message(message_text):
    """Sends a message to your Telegram bot."""
    BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "")
    CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "")
    if BOT_TOKEN == "YOUR_BOT_TOKEN_FROM_BOTFATHER" or CHAT_ID == "YOUR_CHAT_ID_FROM_USERINFOBOT":
        print("WARNING: Telegram Bot Token or Chat ID not configured. Skipping notification.")
        return None
    api_url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"
    try:
        response = requests.post(api_url, json={'chat_id': CHAT_ID, 'text': message_text, 'parse_mode': 'Markdown'})
        response.raise_for_status()
        print("Telegram message sent successfully.")
        return response.json()
    except requests.exceptions.RequestException as e:
        print(f"Error sending Telegram message: {e}")
        if e.response is not None:
             print(f"Telegram API Response: {e.response.text}")
        return None
    except Exception as e:
        print(f"An unexpected error occurred in send_telegram_message: {e}")
        return None

# --- WEBSITE ROUTES ---

@app.route("/")
def home():
    products = load_products()
    return render_template("index.html", products=products[:4]) # Show first 4 on home

@app.route("/products")
def products_page():
    products = load_products()
    return render_template("products.html", products=products)

@app.route("/catalogue")
def catalogue_page():
    return render_template("catalogue.html", catalogue=load_catalogue(), products=load_products())

@app.route("/product-compare")
def product_compare():
    products = load_products()
    selected_ids = []
    for value in request.args.getlist("product"):
        try:
            selected_ids.append(int(value))
        except ValueError:
            continue
    selected = [product for product in products if product.get("id") in selected_ids]
    return render_template("product_compare.html", products=products, selected=selected)

@app.route("/pump-finder")
def pump_finder():
    products = load_products()
    category = request.args.get("category", "").strip().lower()
    application = request.args.get("application", "").strip().lower()
    recommendations = products
    if category:
        recommendations = [
            product for product in recommendations
            if product.get("category_filter", "").lower() == category
        ]
    if application:
        recommendations = [
            product for product in recommendations
            if application in " ".join([
                product.get("name", ""),
                product.get("description", ""),
                *product.get("applications", [])
            ]).lower()
        ]
    return render_template(
        "pump_finder.html",
        products=products,
        recommendations=recommendations if category or application else []
    )

@app.route("/product/<int:product_id>")
def product_detail(product_id):
    product = get_product_by_id(product_id)
    if product:
        return render_template("product_detail.html", product=product)
    else:
        abort(404, description=f"Product with ID {product_id} not found.")

@app.route("/events")
def events_page():
    events = load_events()
    return render_template("events.html", events=events)

@app.route("/event/<int:event_id>")
def event_detail(event_id):
    event = get_event_by_id(event_id)
    if event:
        return render_template("event_detail.html", event=event)
    else:
        abort(404, description=f"Event with ID {event_id} not found.")

@app.route("/about")
def about():
    return render_template("about.html")

@app.route("/privacy-policy")
def privacy_policy():
    return render_template("privacy.html")

@app.route("/terms-of-service")
def terms_of_service():
    return render_template("terms.html")

@app.route("/industries")
def industries_page():
    return render_template("industries.html")

INDUSTRY_DATA = {
    "chemical-processing": {
        "name": "Chemical Processing",
        "headline": "Pumps for Chemical Processing Applications",
        "description": "Corrosive-fluid handling requires pumps constructed from compatible wetted materials. AODD and centrifugal pump options are available in PVDF, polypropylene, and stainless steel for a wide range of chemical transfer applications.",
        "img": "images/BSK-pump-01.jpg",
        "applications": ["Acid transfer", "Solvent handling", "Chemical dosing", "Filter press feed", "Drum decanting"],
        "suitable_products": ["AODD Pumps", "Centrifugal Pumps (PP/PVDF-lined)", "High-Pressure Pumps", "Drum & Container Systems"],
    },
    "pharmaceuticals": {
        "name": "Pharmaceutical Manufacturing",
        "headline": "Hygienic Pumps for Pharmaceutical Applications",
        "description": "FDA and 3-A compliant sanitary AODD pumps with polished stainless steel wetted parts and Tri-Clamp connections support CIP/SIP requirements in pharmaceutical manufacturing environments.",
        "img": "images/sanitary-pump.jpg",
        "applications": ["API transfer", "Slurry handling", "WFI distribution", "Ingredient dosing", "Viscous fluid transfer"],
        "suitable_products": ["Sanitary Pumps (FDA/3-A)", "AODD Pumps (SS)", "Dosing & Drum Pumps"],
    },
    "food-and-beverage": {
        "name": "Food & Beverage",
        "headline": "Sanitary Pumps for Food & Beverage Processing",
        "description": "Sanitary diaphragm pumps with FDA-compliant wetted materials and self-draining design support hygienic fluid transfer in food and beverage production.",
        "img": "images/sanitary-pump.jpg",
        "applications": ["Beverage transfer", "Sauce and paste handling", "Flavour dosing", "Syrup transfer", "CIP cleaning circuits"],
        "suitable_products": ["Sanitary Pumps (FDA/3-A)", "AODD Pumps (SS)"],
    },
    "paint-and-coatings": {
        "name": "Paints & Coatings",
        "headline": "Pumps for Paint, Coatings & Adhesive Transfer",
        "description": "Air-operated diaphragm pumps handle high-viscosity paints, coatings, and adhesives reliably without shear damage. Available in metallic and non-metallic construction.",
        "img": "images/BSK-pump-01.jpg",
        "applications": ["Paint transfer", "Adhesive dispensing", "Ink circulation", "Resin handling", "Coating supply"],
        "suitable_products": ["AODD Pumps (Metallic)", "AODD Pumps (Non-Metallic)", "Drum & Container Systems"],
    },
    "mining": {
        "name": "Mining & Dewatering",
        "headline": "Heavy-Duty Pumps for Mining Applications",
        "description": "Mining-grade AODD pumps with flap-valve design handle abrasive slurries, solids-laden fluids, and dewatering applications in the toughest environments.",
        "img": "images/mining-pump.jpg",
        "applications": ["Mine dewatering", "Tailings transfer", "Slurry handling", "Concentrate pumping", "Acid mine drainage"],
        "suitable_products": ["Mining Pumps (AODD)", "High-Pressure Pumps"],
    },
}

@app.route("/industries/<slug>")
def industry_detail(slug):
    industry = INDUSTRY_DATA.get(slug)
    if not industry:
        abort(404)
    return render_template("industry_detail.html", industry=industry, slug=slug)

@app.route("/resources")
def resources_page():
    return render_template("resources.html")

@app.route("/contact", methods=["GET", "POST"])
def contact():
    if request.method == "POST":
        name = request.form.get("name", "N/A")
        email = request.form.get("email", "N/A")
        phone = request.form.get("phone", "").strip()
        message_content = request.form.get("message", "N/A")

        # --- SAVE TO DATABASE ---
        try:
            db = get_mongo_db()
            if db is not None:
                db.contact_messages.insert_one({
                    "timestamp": datetime.utcnow(),
                    "name": name,
                    "email": email,
                    "phone": phone,
                    "email_phone": email if not phone else f"{email} | {phone}",
                    "message": message_content,
                })
                print("Contact message saved to MongoDB.")
            else:
                print("WARNING: MONGODB_URI not set. Skipping DB write for contact form.")
        except Exception as e:
            print(f"Error saving contact message to MongoDB: {e}")
        # ---

        # --- SEND TELEGRAM NOTIFICATION ---
        contact_details = email if not phone else f"{email} | {phone}"
        telegram_text = f"✉️ *New General Contact Form Submission*:\n\n*Name:* {name}\n*Contact:* {contact_details}\n*Message:* {message_content}"
        send_telegram_message(telegram_text)
        # ---

        return render_template("contact.html", success=True)

    return render_template("contact.html", success=False)

@app.route("/request-quote", methods=["GET", "POST"])
def request_quote():
    products = load_products() # Load products for the dropdown

    if request.method == "POST":
        name = request.form.get("name", "N/A").strip()
        email = request.form.get("email", "N/A").strip()
        phone = request.form.get("phone", "").strip()
        company = request.form.get("company", "N/A").strip()
        selected_products = request.form.getlist("products")
        details = request.form.get("details", "N/A").strip()
        # New application-detail fields
        industry = request.form.get("industry", "").strip()
        fluid = request.form.get("fluid", "").strip()
        flow_rate = request.form.get("flow_rate", "").strip()
        pressure = request.form.get("pressure", "").strip()
        temperature = request.form.get("temperature", "").strip()
        quantity = request.form.get("quantity", "").strip()

        product_str = ", ".join(selected_products) if selected_products else "None Selected"
        contact_info = email if not phone else f"{email} | {phone}"

        # --- SAVE TO DATABASE ---
        try:
            db = get_mongo_db()
            if db is not None:
                db.quote_requests.insert_one({
                    "timestamp": datetime.utcnow(),
                    "name": name,
                    "email": email,
                    "phone": phone,
                    "contact_info": contact_info,
                    "company": company,
                    "selected_products": selected_products,
                    "details": details,
                    "selected_products_text": product_str,
                    "industry": industry,
                    "fluid": fluid,
                    "flow_rate": flow_rate,
                    "pressure": pressure,
                    "temperature": temperature,
                    "quantity": quantity,
                })
                print("Quote request saved to MongoDB.")
            else:
                print("WARNING: MONGODB_URI not set. Skipping DB write for quote form.")
        except Exception as e:
            print(f"Error saving quote request to MongoDB: {e}")
        # ---

        # --- SEND DETAILED TELEGRAM NOTIFICATION ---
        app_details = []
        if industry: app_details.append(f"Industry: {industry}")
        if fluid: app_details.append(f"Fluid: {fluid}")
        if flow_rate: app_details.append(f"Flow Rate: {flow_rate}")
        if pressure: app_details.append(f"Pressure: {pressure}")
        if temperature: app_details.append(f"Temperature: {temperature}")
        if quantity: app_details.append(f"Quantity: {quantity}")
        app_summary = "\n".join(app_details) if app_details else "Not provided"
        product_list_md = "\n - ".join(selected_products) if selected_products else "None Selected"
        telegram_text = (
            f"📝 *New Quote Request — AXFLO*\n\n"
            f"*Name:* {name}\n"
            f"*Contact:* {contact_info}\n"
            f"*Company:* {company}\n\n"
            f"*Products:*\n - {product_list_md}\n\n"
            f"*Application Details:*\n{app_summary}\n\n"
            f"*Requirements:*\n{details}"
        )
        send_telegram_message(telegram_text)
        # ---

        return render_template("request_quote.html", success=True, products=products)

    return render_template("request_quote.html", success=False, products=products)

# --- API Routes ---
@app.route("/api/products")
def api_products():
    products = load_products()
    return jsonify(products)

@app.route("/api/events")
def api_events():
    events = load_events()
    return jsonify(events)

@app.route("/api/refresh-products", methods=["POST"])
def refresh_products():
    """Manual endpoint to refresh products cache"""
    global _products_cache
    with _cache_lock:
        _products_cache = None
    products = load_products()
    return jsonify({"success": True, "message": f"Products cache refreshed. Loaded {len(products)} products."})

@app.route("/api/refresh-events", methods=["POST"])
def refresh_events():
    """Manual endpoint to refresh events cache"""
    global _events_cache
    with _cache_lock:
        _events_cache = None
    events = load_events()
    return jsonify({"success": True, "message": f"Events cache refreshed. Loaded {len(events)} events."})

@app.route("/api/order", methods=["POST"])
def place_order():
    try:
        data = request.get_json()
        if not data: return jsonify({"success": False, "message": "Invalid JSON payload."}), 400
        product_name = data.get("productName", "N/A")
        buyer = data.get("buyer", "N/A")
        contact = data.get("contact", "N/A")
        # Optional: Send Telegram
        telegram_order_text = f"🛒 *New Order Inquiry (via Modal):*\n\n*Product:* {product_name}\n*Buyer:* {buyer}\n*Contact:* {contact}"
        send_telegram_message(telegram_order_text)
        return jsonify({"success": True, "message": "Order inquiry received successfully!"})
    except Exception as e:
        print(f"Error processing order API request: {e}")
        return jsonify({"success": False, "message": "Server error processing request."}), 500

@app.route("/health", methods=["GET"])
def health_check():
    """Health check endpoint for debugging MongoDB and environment configuration"""
    health_status = {
        "status": "healthy",
        "timestamp": datetime.utcnow().isoformat(),
        "mongodb": {
            "configured": bool(MONGODB_URI),
            "connected": False,
            "database": MONGODB_DB,
            "message": ""
        },
        "telegram": {
            "bot_token_set": bool(os.environ.get("TELEGRAM_BOT_TOKEN", "")),
            "chat_id_set": bool(os.environ.get("TELEGRAM_CHAT_ID", ""))
        },
        "environment": {
            "port": os.environ.get("PORT", "5000"),
            "debug_mode": app.debug
        }
    }
    
    # Test MongoDB connection
    if not MONGODB_URI:
        health_status["mongodb"]["message"] = "MONGODB_URI environment variable not set"
        health_status["status"] = "warning"
        print("[HEALTH CHECK] MongoDB URI not configured")
    else:
        try:
            # Test the connection with a short timeout
            test_client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=5000)
            test_client.admin.command('ping')
            health_status["mongodb"]["connected"] = True
            health_status["mongodb"]["message"] = "Successfully connected to MongoDB"
            print("[HEALTH CHECK] MongoDB connection successful")
            test_client.close()
        except Exception as e:
            health_status["mongodb"]["connected"] = False
            health_status["mongodb"]["message"] = str(e)
            health_status["status"] = "unhealthy"
            print(f"[HEALTH CHECK] MongoDB connection failed: {e}")
    
    # Determine overall status
    if health_status["mongodb"]["configured"] and not health_status["mongodb"]["connected"]:
        health_status["status"] = "unhealthy"
    elif not health_status["mongodb"]["configured"]:
        health_status["status"] = "warning"
    
    http_code = 200 if health_status["status"] == "healthy" else (503 if health_status["status"] == "unhealthy" else 200)
    return jsonify(health_status), http_code

# --- Error Handling ---
@app.errorhandler(404)
def page_not_found(e):
    return render_template('404.html', error=e), 404

@app.errorhandler(500)
def internal_server_error(e):
    print(f"Server Error: {e}") # Log the actual error
    return render_template('500.html', error="An internal server error occurred."), 500 # Don't pass raw error object

# --- Initialize Database and File Watcher ---
file_observer = None

# --- RUN SERVER ---
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    file_observer = start_file_watcher()
    try:
        # Set debug=False for production deployment!
        app.run(debug=False, host='0.0.0.0', port=port)
    finally:
        # Clean up file watcher when server stops
        if file_observer:
            file_observer.stop()
            file_observer.join()
            print("File watcher stopped")








