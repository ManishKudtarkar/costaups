from flask import Flask, render_template, request, jsonify, redirect, url_for, abort
import json
import os
import requests # For Telegram
from datetime import datetime
import hmac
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


@app.before_request
def redirect_to_canonical_host():
    host = (request.host or "").lower().split(":")[0]
    if host in {"costaups.com", "upsbatteriesindia.com", "www.upsbatteriesindia.com"}:
        path = request.full_path.rstrip("?")
        return redirect(f"https://www.costaups.com{path}", code=301)
    return None


@app.after_request
def add_cache_headers(response):
    """Cache static assets aggressively to speed up repeat visits."""
    if request.path.startswith('/static/'):
        response.cache_control.public = True
        response.cache_control.max_age = 60 * 60 * 24 * 7
    return response


@app.route("/favicon.ico")
def favicon():
    return app.send_static_file("images/costa-power-mark.png")


@app.route("/google6b87610183eec256.html")
def google_site_verification():
    return render_template("google6b87610183eec256.html")


@app.route("/robots.txt")
def robots():
    content = """User-agent: *
Allow: /

# Disallow admin/API endpoints from indexing
Disallow: /api/
Disallow: /health
Disallow: /pump-finder
Disallow: /events
Disallow: /price-list

Sitemap: https://www.costaups.com/sitemap.xml
"""
    return Response(content, mimetype="text/plain")


@app.route("/sitemap.xml")
def sitemap():
    today = datetime.utcnow().strftime("%Y-%m-%d")
    pages = []

    # Core pages
    pages.append({"url": "https://www.costaups.com/",                    "priority": "1.0", "changefreq": "weekly"})
    pages.append({"url": "https://www.costaups.com/catalogue",           "priority": "0.9", "changefreq": "weekly"})
    pages.append({"url": "https://www.costaups.com/products",             "priority": "0.9", "changefreq": "weekly"})
    pages.append({"url": "https://www.costaups.com/ups",                  "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/stabilizers",          "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/amc",                  "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/inverters",            "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/product-compare",      "priority": "0.6", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/battery-finder",       "priority": "0.7", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/about",                "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/contact",              "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/request-quote",        "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/industries",           "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/resources",            "priority": "0.7", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/export",               "priority": "0.8", "changefreq": "monthly"})
    pages.append({"url": "https://www.costaups.com/privacy-policy",       "priority": "0.3", "changefreq": "yearly"})
    pages.append({"url": "https://www.costaups.com/terms-of-service",     "priority": "0.3", "changefreq": "yearly"})

    # Industry detail pages
    industry_slugs = ["home-office-backup", "data-centres", "solar-energy", "telecom-infrastructure", "mobility"]
    for slug in industry_slugs:
        pages.append({"url": f"https://www.costaups.com/industries/{slug}", "priority": "0.7", "changefreq": "monthly"})

    # Dynamic product pages
    products = load_products()
    for product in products:
        product_ref = product.get("slug") or product.get("id")
        if product_ref:
            pages.append({
                "url": f"https://www.costaups.com/product/{product_ref}",
                "priority": "0.8",
                "changefreq": "monthly"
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
MONGODB_DB = os.environ.get('MONGODB_DB', 'costa_power')

mongo_client = MongoClient(MONGODB_URI) if MONGODB_URI else None


def get_mongo_db():
    if mongo_client is None:
        return None
    return mongo_client[MONGODB_DB]

# --- Helper Functions ---

# Global variables to cache data
_products_cache = None
_supabase_products_cache = None
_supabase_cache_ts = 0.0
_SUPABASE_CACHE_TTL = 15  # seconds (also cleared instantly via POST /api/revalidate)
_events_cache = None
_cache_lock = threading.Lock()


def _get_supabase_config():
    url = (
        os.environ.get("SUPABASE_URL")
        or os.environ.get("NEXT_PUBLIC_SUPABASE_URL")
        or ""
    ).strip().rstrip("/")
    key = (
        os.environ.get("SUPABASE_PUBLISHABLE_KEY")
        or os.environ.get("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
        or os.environ.get("SUPABASE_ANON_KEY")
        or os.environ.get("NEXT_PUBLIC_SUPABASE_ANON_KEY")
        or ""
    ).strip()
    return url, key


def _map_supabase_category_filter(category):
    cat = str(category or "").strip().casefold()
    if "lithium" in cat:
        return "lithium"
    if "solar" in cat:
        return "solar"
    if "automotive" in cat:
        return "automotive"
    if "industrial" in cat and "battery" in cat:
        return "industrial"
    if "stabilizer" in cat:
        return "stabilizer"
    if "inverter" in cat:
        return "inverter"
    return "ups"


def _format_supabase_price(price):
    if price is None or price == "":
        return "Request a quote"
    try:
        num = float(price)
        if num == int(num):
            return f"₹{int(num):,}"
        return f"₹{num:,.2f}"
    except (TypeError, ValueError):
        return "Request a quote"


def _map_supabase_product(row):
    specs = row.get("specs") if isinstance(row.get("specs"), dict) else {}
    category = str(row.get("category") or "UPS System").strip()
    brand = (
        str(specs.get("Brand") or specs.get("brand") or "").strip()
        or "Confirmed on enquiry"
    )
    description = str(row.get("description") or "").strip()
    image_url = str(row.get("image_url") or "").strip() or "images/costa-power-mark.png"
    applications = []
    if isinstance(specs.get("Applications"), str):
        applications = [a.strip() for a in specs["Applications"].split(",") if a.strip()]
    return {
        "id": str(row.get("id") or row.get("slug")),
        "name": str(row.get("name") or "").strip(),
        "slug": str(row.get("slug") or "").strip(),
        "category": category,
        "category_filter": _map_supabase_category_filter(category),
        "brand_options": brand,
        "price": _format_supabase_price(row.get("price")),
        "description": description,
        "long_description": description,
        "img": image_url,
        "applications": applications,
        "specs": {str(k): str(v) for k, v in specs.items() if v is not None},
        "datasheet": None,
        "related_ids": [],
        "source": "supabase",
    }


def load_supabase_products():
    """Fetches published products from Supabase REST API with short TTL caching."""
    global _supabase_products_cache, _supabase_cache_ts

    url, key = _get_supabase_config()
    if not url or not key:
        return []

    now = time.monotonic()
    with _cache_lock:
        if (
            _supabase_products_cache is not None
            and (now - _supabase_cache_ts) < _SUPABASE_CACHE_TTL
        ):
            return _supabase_products_cache

    headers = {"apikey": key}
    # Legacy JWT anon keys also work with Authorization Bearer; modern sb_publishable_ keys use apikey.
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"

    try:
        resp = requests.get(
            f"{url}/rest/v1/products",
            params={
                "select": "id,name,slug,category,price,description,image_url,specs,is_published,created_at,updated_at",
                "is_published": "eq.true",
                "order": "created_at.desc",
            },
            headers=headers,
            timeout=4,
        )
        resp.raise_for_status()
        rows = resp.json()
        mapped = [_map_supabase_product(r) for r in rows if isinstance(r, dict) and r.get("name")]
        with _cache_lock:
            _supabase_products_cache = mapped
            _supabase_cache_ts = now
        return mapped
    except Exception as e:
        print(f"WARNING: Could not fetch Supabase products: {e}")
        with _cache_lock:
            return _supabase_products_cache or []


@app.template_global("product_img_url")
def product_img_url(image_path, external=False):
    raw = str(image_path or "").strip()
    if raw.startswith(("http://", "https://")):
        return raw
    if not raw:
        raw = "images/costa-power-mark.png"
    return url_for("static", filename=raw, _external=external)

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

def load_local_products():
    """Loads baseline product data from data/products.json with caching."""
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


def load_products():
    """Merges live published Supabase products (first) with data/products.json."""
    local_products = load_local_products()
    remote_products = load_supabase_products()
    if not remote_products:
        return local_products

    # Deduplicate by slug so a Supabase item with the same slug overrides the static JSON entry
    remote_slugs = {
        str(p.get("slug") or "").strip().casefold()
        for p in remote_products
        if p.get("slug")
    }
    remaining_local = [
        p for p in local_products
        if str(p.get("slug") or "").strip().casefold() not in remote_slugs
    ]
    return remote_products + remaining_local


def load_batteries():
    return [
        product for product in load_products()
        if str(product.get("category") or "").strip().casefold().endswith("battery")
    ]


def load_catalogue():
    """Loads the battery range index."""
    catalogue_path = os.path.join(BASE_DIR, "data", "catalogue.json")
    try:
        with open(catalogue_path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError) as e:
        print(f"ERROR: catalogue index unavailable: {e}")
        return {
            "title": "Costa Power Product Range",
            "portfolio": [],
            "brand_note": "Product availability and compatibility must be confirmed with Costa Power."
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
    """Finds a single product by integer ID, UUID string, or slug."""
    target = str(product_id).strip()
    products = load_products()
    for product in products:
        if product.get("id") is not None and str(product.get("id")).strip() == target:
            return product
    for product in products:
        if product.get("slug") and str(product.get("slug")).strip().casefold() == target.casefold():
            return product
    return None


PRODUCT_GALLERY_IMAGES = {
    1: ["images/left_tubular_battery.jpg", "images/enva-tubular.jpg", "images/exide-nxt.webp"],
    2: ["images/Exidebattery3.webp", "images/Exidebattery4.jpg", "images/exide_battery.webp"],
    3: ["images/PanasonicsmfBatteries.jpg", "images/PanasonicsmfBatteries2.webp", "images/smfbatteries_ups.webp", "images/12V-VRLA.jpg"],
    4: ["images/2V-Cells-VRLA-min.jpg"],
    5: ["images/LithiumUPSBattery.jpg"],
    7: ["images/ups_battery_banner.webp", "images/upsbatterybackup1.webp"],
    8: ["images/exide_battery.webp", "images/exidebattery.jpg"],
    10: ["images/SRV3KUXI-Apc.webp"],
    11: ["images/APC-10kVA.webp"],
    12: ["images/bpe-hxi-series-10-40kva.webp", "images/BPE1-3.webp"],
    13: ["images/bpe-hxi-series-10-40kva.webp", "images/bpe-ups.webp"],
    14: ["images/Libert-gxt-mt-6kva-UPS.webp", "images/Libert-gxt-mtx-6kva-ups.webp"],
    15: ["images/20kVA-vertiv.webp"],
    16: ["images/80kva-hipulse-u-1.webp", "images/80kva-hipulse-u-2.webp"],
    17: ["images/Microtek-Online-UPS.webp"],
    18: ["images/IP11-Series-IT-UPS.webp"],
    19: ["images/3-kva-online-numeric-ups-500x500.jpg"],
    20: ["images/3-Alfa-Servo-Stablizer.webp", "images/Alfa_Servo_Stablizer.webp"],
    21: ["images/vguard-banner.jpg"],
    22: ["images/18Ahquantabatteries.webp", "images/26ahQuantaBatteries.webp", "images/100AHQuanta24nos.webp"],
    23: ["images/100AHQuanta24nos.webp", "images/QuantaBattery1.jpg", "images/QuantatBattery2.webp"],
    24: ["images/150AhBatteries.webp", "images/200AhExideMakeBattery68Nos.jpeg"],
    25: ["images/RocketBattery.jpg", "images/RocketBattery1.jpg", "images/RocketBattery2.webp", "images/rockettubularbattery1.jpg"],
    26: ["images/BR-1500G-IN.webp", "images/apc-off.webp", "images/apc_ups_backup.webp"],
    27: ["images/SRC5KUXI.webp", "images/SRC6KUXI-IN.webp", "images/SURT20KUXI-IN.webp"],
    28: ["images/20-kva-apc-easy-ups.jpg", "images/40kVA-easy-ups.webp"],
    29: ["images/APCUPS3S40kVA1.webp", "images/40kVA-easy-ups.webp"],
    30: ["images/digital-home-ups-600va-1400va.jpg", "images/SINEWAVE-UPS.webp"],
    31: ["images/SINEWAVESTATICUPS.webp"],
    32: ["images/alfa_3Online_ups.webp", "images/alfa-online-ups.jpg"],
    33: ["images/delta_ups_new.webp"],
    34: ["images/delta_ups_new.webp"],
    35: ["images/delta-online-ups.webp"],
    36: ["images/12V-VRLA.jpg", "images/Exidebattery4.jpg"],
    37: ["images/LUMINOUSUPS2.jpg", "images/LUMINOUSUPS3.webp"],
    38: ["images/LuminousInventor.jpg", "images/left_tubular_battery.jpg"],
    39: ["images/luminous_inverter.webp", "images/wall_mount_inverter.webp"],
    40: ["images/microtekinverter.jpg"],
    41: ["images/hitachii4t-preview.webp"],
    44: ["images/liebert-gxt-mt-2kva.webp", "images/liebert-gxt-mt-3kva.webp"],
    45: ["images/Libert-gxt-rt-1kva.webp", "images/Libert-gxt-rt-2kva.webp", "images/Libert-gxt-rt-3kva-LBS.webp"],
    46: ["images/60-kva-hitachi-i6e-ups-500x500.webp", "images/hitachi-i6e-three-phase.webp"],
    47: ["images/Hitachi-Three-i6-Series.webp"],
    48: ["images/SRV2KUXI-IN-APC.webp", "images/srv2kuxi-in.webp", "images/SRV2KUXI.webp"],
    49: ["images/SRV3KL-IN.png"],
    50: ["images/SRC5KUXI.png"],
    51: ["images/SRC6KUXI-IN.webp"],
    52: ["images/APCEasy_industrialUps.webp", "images/40kVA-easy-ups.webp"],
    53: ["images/SURT192XLBP-IN.png"],
    54: ["images/Liebert-ItON-vertiveups.webp", "images/emerson_600_va.jpg", "images/emerson_600_va_1.jpg"],
    55: ["images/Liebert-gxt-mt-10kVA-3x1.webp", "images/liebert-gxt-mt-plus-10kva.png", "images/Vertiv-10kVA.webp"],
    56: ["images/20kVA-vertiv.webp"],
    57: ["images/cp-ups-508x635-liebert-powerbank-lsa.png"],
    58: ["images/60kVA-vertiv.webp", "images/60kVA-Vertiv.png"],
    59: ["images/Liebert-eXM-80kW-200kW.webp"],
    60: ["images/Liebert-APM-30kW-300kW.webp", "images/300KVAVertiv.webp"],
    61: ["images/Liebert-APM-400kW-600kW.png", "images/Vertiv-Liebert-APM-2-UPS-30-600kW.png"],
    63: ["images/Liebert-AF3.webp"],
    64: ["images/bpe-ups.webp"],
    65: ["images/bpe-ups.webp"],
    66: ["images/bpe-hxi-series-10-40kva.png", "images/BPE1-3.webp", "images/BPE-1-2.jpg"],
    67: ["images/delta-RT-series.webp"],
    68: ["images/HS11-Series-IT-UPS.webp"],
    69: ["images/hitachi_single_phase.webp"],
    70: ["images/hitachi_single_phase.webp"],
    71: ["images/hitachi-30kva.jpg"],
    72: ["images/Hitachi-Three-i6-Series.webp"],
    73: ["images/hitachii4t-preview.png"],
    74: ["images/Microtek-Online-UPS-1kVA.webp"],
    75: ["images/Microtek-Online-UPS-5.5kVA.webp"],
    76: ["images/numeric_ups.webp", "images/NumbericUPS1.jpg"],
    77: ["images/numeric-three-phase.webp"],
    78: ["images/numeric-three.webp"],
    79: ["images/Alfa-7-50kvA.jpg", "images/10KVAAlfaUPS-1.webp", "images/10kvaAlphaUPS.webp"],
    80: ["images/huawei-modular-ups.jpg"],
    81: ["images/10-kva-Prostaar.jpg", "images/prostarups10kva.webp", "images/ProstramUps.webp"],
    84: ["images/falconups1.jpg", "images/falconups2.jpg"],
    85: ["images/SuKamUPS1.jpg", "images/SuKamUPS2.jpg"],
    86: ["images/IntelliQ-1Phase1.jpg", "images/ColossalSeries2.jpg", "images/ColossalSeries3.jpg"],
    87: ["images/IntelliQ-3Phase3.jpg", "images/IntelliQSeries1.jpg", "images/IntelliQSeries2.jpg"],
    88: ["images/left_modular_ups.webp", "images/block_enterprise_ups.webp"],
    89: ["images/block_diesel_rotary_ups.jpg"],
    90: ["images/Rental-UPS.jpg"],
    91: ["images/refurbishment.webp"],
    92: ["images/luminous-electra-sq.webp", "images/luminous_ups.webp"],
    93: ["images/quanta-batt.webp", "images/quanta-battery.webp", "images/QuantaBattery1.jpg", "images/QuantatBattery2.webp"],
    97: ["images/26AhExidebattery.jpg"],
    98: ["images/PanasonicsmfBatteries.jpg", "images/PanasonicsmfBatteries1.jpg", "images/PanasonicsmfBatteries2.webp", "images/panasonicBattery-1.jpg", "images/panasonicBattery-2.jpg", "images/pansonic_batteries.webp"],
    99: ["images/60kVAExidebatti.jpeg", "images/exide_battery_dis.webp"],
    102: ["images/wall_inverter.jpg", "images/luminous_inverter.webp", "images/left_home_inverter.jpg"],
    103: ["images/microtekinverter.jpg", "images/microtek-inverter.webp"],
    104: ["images/ServoStabilizers.webp", "images/voltage_stabilizer.webp"],
    105: ["images/JointSingleVoltageStabilize.jpg", "images/left_home_stabilizer.jpg"],
    106: ["images/JoinThreePhaseStabilizer.jpg", "images/80kVA-stabilizer.jpg", "images/left_industrial_stabilizer.jpg"],
}


def get_product_gallery_images(product):
    images = []
    extra = []
    pid = product.get("id")
    if pid in PRODUCT_GALLERY_IMAGES:
        extra = PRODUCT_GALLERY_IMAGES.get(pid, [])
    for image_path in [product.get("img")] + extra:
        if not image_path or image_path in images:
            continue
        if str(image_path).startswith(("http://", "https://")) or os.path.isfile(
            os.path.join(BASE_DIR, "static", image_path)
        ):
            images.append(image_path)
    return images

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
    portfolio = load_catalogue().get("portfolio", [])
    return render_template("index.html", products=products[:4], portfolio=portfolio)

def _catalog_filter_group(product):
    cat = str(product.get("category") or "").strip().casefold()
    cf = str(product.get("category_filter") or "").strip().casefold()
    if cat == "ups system":
        return "ups-system"
    if cat == "ups battery":
        return "ups-battery"
    if cat == "inverter battery":
        return "inverter-battery"
    if cat == "inverter":
        return "inverter"
    if cat == "voltage stabilizer":
        return "stabilizer"
    if cf in {"lithium", "solar", "industrial", "automotive"}:
        return cf
    return cf or "other"


def _extract_product_brands(products):
    ignore = {"confirmed on enquiry", "multiple brands", ""}
    seen = {}
    for p in products:
        raw = str(p.get("brand_options") or "").strip()
        if raw.casefold() in ignore:
            continue
        primary = raw.split("/")[0].strip()
        if primary and primary.casefold() not in ignore:
            seen[primary] = seen.get(primary, 0) + 1
    return sorted(seen.items(), key=lambda kv: (-kv[1], kv[0].casefold()))


def _get_spec_highlight(product):
    specs = product.get("specs") or {}
    for key in ("Rating", "Range", "Published rating range", "Published range", "Capacity", "Model", "Models", "Series", "Types"):
        val = specs.get(key)
        if val and len(str(val)) <= 28:
            return str(val)
    return ""


@app.route("/products")
def products_page():
    all_products = load_products()
    products = load_batteries()
    category = request.args.get("category", "").strip().casefold()
    category_titles = {
        "ups": "UPS Batteries",
        "inverter": "Inverter Batteries",
        "lithium": "Lithium Batteries",
        "solar": "Solar Batteries",
        "industrial": "Industrial Batteries",
        "automotive": "Automotive Batteries",
    }
    if category:
        if category not in category_titles:
            abort(404)
        products = [
            product for product in products
            if str(product.get("category_filter") or "").casefold() == category
        ]
    products, range_title = filter_products_by_range(products, request.args.get("range"))
    return render_template(
        "products.html",
        products=products,
        product_category=range_title or category_titles.get(category),
        active_page="products",
        brands=_extract_product_brands(products),
        show_filters=len(products) > 3,
        total_catalog_count=len(all_products),
    )

@app.route("/catalogue")
def catalogue_page():
    all_products = load_products()
    catalog_items = []
    group_counts = {}
    for p in all_products:
        group = _catalog_filter_group(p)
        group_counts[group] = group_counts.get(group, 0) + 1
        catalog_items.append({
            **p,
            "filter_group": group,
            "brand_primary": (str(p.get("brand_options") or "").split("/")[0].strip()),
            "spec_highlight": _get_spec_highlight(p),
            "search_blob": " ".join([
                str(p.get("name") or ""),
                str(p.get("description") or ""),
                str(p.get("brand_options") or ""),
                str(p.get("category") or ""),
                " ".join(str(v) for v in (p.get("specs") or {}).values()),
            ]).casefold(),
        })
    filter_tabs = [
        ("all", "All Products", len(all_products)),
        ("ups-system", "UPS Systems", group_counts.get("ups-system", 0)),
        ("ups-battery", "UPS Batteries", group_counts.get("ups-battery", 0)),
        ("inverter-battery", "Inverter Batteries", group_counts.get("inverter-battery", 0)),
        ("inverter", "Inverters", group_counts.get("inverter", 0)),
        ("stabilizer", "Voltage Stabilizers", group_counts.get("stabilizer", 0)),
        ("industrial", "Industrial Batteries", group_counts.get("industrial", 0)),
        ("lithium", "Lithium", group_counts.get("lithium", 0)),
        ("solar", "Solar", group_counts.get("solar", 0)),
        ("automotive", "Automotive", group_counts.get("automotive", 0)),
    ]
    filter_tabs = [tab for tab in filter_tabs if tab[2] > 0]
    brands = _extract_product_brands(all_products)
    return render_template(
        "catalogue.html",
        catalogue=load_catalogue(),
        products=catalog_items,
        filter_tabs=filter_tabs,
        brands=brands,
        stats={
            "total": len(all_products),
            "ups": group_counts.get("ups-system", 0),
            "batteries": sum(
                group_counts.get(k, 0)
                for k in ("ups-battery", "inverter-battery", "industrial", "lithium", "solar", "automotive")
            ),
            "inverters": group_counts.get("inverter", 0),
            "stabilizers": group_counts.get("stabilizer", 0),
            "brands": len(brands),
        },
    )


PRODUCT_RANGE_TERMS = {
    "online": ("online",),
    "back-ups": ("back ups",),
    "single-phase": ("single phase",),
    "three-phase": ("three phase",),
    "industrial": ("industrial",),
    "apc": ("apc",),
    "vertiv": ("vertiv",),
    "numeric": ("numeric",),
    "hitachi": ("hitachi",),
    "delta": ("delta",),
    "bpe": ("bpe",),
    "eaton": ("eaton",),
    "luminous": ("luminous",),
    "microtek": ("microtek",),
    "exide": ("exide",),
    "quanta": ("quanta",),
    "rocket": ("rocket",),
    "panasonic": ("panasonic",),
    "smf-vrla": ("smf", "vrla"),
    "tubular": ("tubular",),
    "lithium": ("lithium",),
    "solar": ("solar",),
    "alfa": ("alfa",),
    "v-guard": ("v guard",),
    "servo": ("servo",),
    "amaron": ("amaron",),
    "su-kam": ("su kam",),
    "huawei": ("huawei",),
    "prostar": ("prostar",),
    "sentronics": ("sentronics",),
    "nishon": ("nishon",),
    "oil-cooled": ("oil cooled",),
    "modular": ("modular",),
    "drups": ("drups",),
    "rental": ("rent",),
    "pre-owned": ("pre owned",),
    "line-interactive": ("line interactive",),
}

PRODUCT_RANGE_LABELS = {
    "online": "Online UPS",
    "back-ups": "Back-UPS",
    "single-phase": "Single-Phase UPS",
    "three-phase": "Three-Phase UPS",
    "industrial": "Industrial Products",
    "smf-vrla": "SMF VRLA Batteries",
    "tubular": "Tubular Batteries",
    "lithium": "Lithium Batteries",
    "solar": "Solar Batteries",
    "servo": "Servo Voltage Stabilizers",
    "v-guard": "V-Guard Stabilizers",
    "amaron": "Amaron Quanta Batteries",
    "su-kam": "Su-Kam UPS",
    "huawei": "Huawei Modular UPS",
    "prostar": "Prostar UPS",
    "sentronics": "Sentronics UPS",
    "nishon": "Nishon UPS",
    "oil-cooled": "Oil-Cooled Servo Stabilizers",
    "modular": "Modular UPS",
    "drups": "Diesel Rotary UPS (DRUPS)",
    "rental": "UPS on Rent",
    "pre-owned": "Pre-Owned / Refurbished UPS",
    "line-interactive": "Line-Interactive UPS"
}


def filter_products_by_range(products, range_key):
    range_key = (range_key or "").strip().casefold()
    if not range_key:
        return products, None
    terms = PRODUCT_RANGE_TERMS.get(range_key)
    if terms is None:
        abort(404)

    normalized_terms = tuple(term.replace("-", " ") for term in terms)
    filtered = []
    for product in products:
        searchable = json.dumps(product, ensure_ascii=False).casefold().replace("-", " ")
        if all(term in searchable for term in normalized_terms):
            filtered.append(product)
    return filtered, PRODUCT_RANGE_LABELS.get(range_key, range_key.replace("-", " ").title())


def render_portfolio_item(item_id, active_page):
    item = next(
        (item for item in load_catalogue().get("portfolio", []) if item.get("id") == item_id),
        None
    )
    if item is None:
        abort(404)
    return render_template("portfolio_item.html", item=item, active_page=active_page)


def render_product_category(category, title, active_page, product_type=None):
    products = [
        product for product in load_products()
        if product.get("category_filter", "").lower() == category
        and (product_type is None or product.get("category") == product_type)
    ]
    products, range_title = filter_products_by_range(products, request.args.get("range"))
    range_key = (request.args.get("range") or "").strip().casefold()
    if category == "stabilizer" and range_key == "three-phase":
        range_title = "Three-Phase Stabilizers"
    elif category == "ups" and range_key == "industrial":
        range_title = "Industrial UPS"
    return render_template(
        "products.html",
        products=products,
        product_category=range_title or title,
        active_page=active_page,
        brands=_extract_product_brands(products),
        show_filters=len(products) > 3,
        total_catalog_count=len(load_products()),
    )


@app.route("/ups")
def ups_page():
    return render_product_category("ups", "UPS", "ups", "UPS System")


@app.route("/stabilizers")
def stabilizer_page():
    return render_product_category("stabilizer", "Stabilizer", "stabilizer")


@app.route("/amc")
def amc_page():
    return render_portfolio_item("maintenance", "amc")


@app.route("/inverters")
def inverter_page():
    return render_product_category("inverter", "Inverter", "inverter", "Inverter")


@app.route("/price-list")
def retired_price_list():
    return redirect(url_for("catalogue_page"), code=301)


@app.route("/product-compare")
def product_compare():
    products = load_batteries()
    selected_ids = []
    for value in request.args.getlist("product"):
        try:
            selected_ids.append(int(value))
        except ValueError:
            continue
    selected = [product for product in products if product.get("id") in selected_ids]
    return render_template("product_compare.html", products=products, selected=selected)

@app.route("/battery-finder")
def battery_finder():
    products = load_batteries()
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
        "battery_finder.html",
        products=products,
        recommendations=recommendations if category or application else []
    )

@app.route("/pump-finder")
def legacy_battery_finder():
    return redirect(url_for("battery_finder"), code=301)

@app.route("/product/<string:product_id>")
def product_detail(product_id):
    product = get_product_by_id(product_id)
    if product:
        slug = str(product.get("slug") or "").strip()
        if slug and str(product_id).strip() != slug:
            return redirect(url_for("product_detail", product_id=slug), code=301)
        category_routes = {
            "UPS System": ("ups_page", "ups", "UPS products"),
            "Inverter": ("inverter_page", "inverter", "Inverters"),
            "Voltage Stabilizer": ("stabilizer_page", "stabilizer", "Stabilizers"),
        }
        endpoint, active_page, browse_label = category_routes.get(
            product.get("category"),
            ("products_page", "products", "Batteries")
        )
        related_products = []
        for rel_id in product.get("related_ids") or []:
            rel = get_product_by_id(rel_id)
            if rel and rel.get("id") != product.get("id"):
                related_products.append(rel)
            if len(related_products) >= 4:
                break
        return render_template(
            "product_detail.html",
            product=product,
            gallery_images=get_product_gallery_images(product),
            related_products=related_products,
            active_page=active_page,
            browse_url=url_for(endpoint),
            browse_label=browse_label
        )
    else:
        abort(404, description=f"Product with ID {product_id} not found.")

@app.route("/events")
def events_page():
    return redirect(url_for("resources_page"), code=301)

@app.route("/event/<int:event_id>")
def event_detail(event_id):
    return redirect(url_for("resources_page"), code=301)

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
    return render_template("industries.html", industries=INDUSTRY_DATA)

INDUSTRY_DATA = {
    "home-office-backup": {
        "name": "Home & Office Backup",
        "headline": "Battery Backup for Home and Office",
        "description": "Choose a battery around the inverter or UPS, the connected load and the backup duration you need. We can help compare compatible battery types and capacities.",
        "img": "images/inverter_battery_mumbai.webp",
        "applications": ["Home inverter backup", "Office workstations", "Lighting and fans", "Routers and essential equipment"],
        "suitable_products": ["Tubular Inverter Batteries", "Flat Plate Inverter Batteries", "SMF UPS Batteries"],
    },
    "data-centres": {
        "name": "Data Centres & IT",
        "headline": "UPS Battery Support for Critical IT",
        "description": "UPS battery banks help provide backup power for servers, network equipment and critical infrastructure. Compatibility, runtime and battery-string design should be confirmed for each UPS.",
        "img": "images/industrial-ups-battery.webp",
        "applications": ["Server rooms", "Data centre UPS systems", "Network cabinets", "Critical IT equipment"],
        "suitable_products": ["SMF VRLA UPS Batteries", "Front Terminal UPS Batteries", "Industrial Battery Banks"],
    },
    "solar-energy": {
        "name": "Solar Energy",
        "headline": "Energy Storage for Solar Systems",
        "description": "Solar battery storage is sized to the system architecture, daily energy use and desired autonomy. Confirm chemistry and inverter compatibility before choosing a battery.",
        "img": "images/solar_panel.webp",
        "applications": ["Off-grid solar", "Hybrid solar backup", "Rural electrification", "Essential household loads"],
        "suitable_products": ["Solar Deep-Cycle Batteries", "Lithium-Ion Backup Batteries", "Tubular Inverter Batteries"],
    },
    "telecom-infrastructure": {
        "name": "Telecom & Infrastructure",
        "headline": "Backup Batteries for Telecom Infrastructure",
        "description": "Telecom and infrastructure backup systems depend on correctly matched battery strings, chargers and enclosures. Front-terminal and stationary options can be considered for the installation.",
        "img": "images/2V-Cells-VRLA.jpg",
        "applications": ["Telecom network cabinets", "Remote infrastructure", "Control systems", "Emergency communications"],
        "suitable_products": ["Front Terminal UPS Batteries", "Industrial Battery Banks", "Lithium-Ion Backup Batteries"],
    },
    "mobility": {
        "name": "Mobility & Vehicles",
        "headline": "Battery Options for Vehicles and Mobility",
        "description": "Vehicle and mobility batteries must match the manufacturer's fitment, voltage, capacity and charging requirements. Share the existing battery label or equipment details to check compatibility.",
        "img": "images/sealedcalcium.jpg",
        "applications": ["Passenger vehicles", "Light commercial vehicles", "Selected electric mobility systems", "Fleet replacement"],
        "suitable_products": ["Automotive Starting Batteries", "Lithium-Ion Backup Batteries"],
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

@app.route("/export")
def export_page():
    return render_template("export.html", active_page="export")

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
    products = load_products()

    if request.method == "POST":
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip()
        phone = request.form.get("phone", "").strip()
        company = request.form.get("company", "").strip()
        selected_products = request.form.getlist("products")
        product_requirement = request.form.get("product_requirement", "").strip()
        if product_requirement and product_requirement not in selected_products:
            selected_products.append(product_requirement)
        details = request.form.get("details", "").strip()
        city = request.form.get("city", "").strip()

        missing_fields = [
            label for label, value in [
                ("Full name", name),
                ("Company", company),
                ("Email", email),
                ("Phone", phone),
                ("City", city),
            ] if not value
        ]
        if missing_fields:
            return render_template(
                "request_quote.html",
                success=False,
                error=f"Please fill in all required fields: {', '.join(missing_fields)}.",
                products=products,
            ), 400
        # Battery requirement fields
        industry = request.form.get("industry", "").strip()
        application = request.form.get("application", "").strip()
        capacity = request.form.get("capacity", "").strip()
        backup_time = request.form.get("backup_time", "").strip()
        system_voltage = request.form.get("system_voltage", "").strip()
        quantity = request.form.get("quantity", "").strip()

        product_str = ", ".join(selected_products) if selected_products else "None Selected"
        contact_info = " | ".join(value for value in (email, phone) if value) or "Not provided"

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
                    "product_requirement": product_requirement,
                    "city": city,
                    "details": details,
                    "selected_products_text": product_str,
                    "industry": industry,
                    "application": application,
                    "capacity": capacity,
                    "backup_time": backup_time,
                    "system_voltage": system_voltage,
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
        if application: app_details.append(f"Application: {application}")
        if city: app_details.append(f"City / Location: {city}")
        if capacity: app_details.append(f"Required Capacity: {capacity}")
        if backup_time: app_details.append(f"Backup Time: {backup_time}")
        if system_voltage: app_details.append(f"System Voltage: {system_voltage}")
        if quantity: app_details.append(f"Quantity: {quantity}")
        app_summary = "\n".join(app_details) if app_details else "Not provided"
        product_list_md = "\n - ".join(selected_products) if selected_products else "None Selected"
        telegram_text = (
            f"📝 *New Product Enquiry — Costa Power*\n\n"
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
    global _products_cache, _supabase_products_cache, _supabase_cache_ts
    with _cache_lock:
        _products_cache = None
        _supabase_products_cache = None
        _supabase_cache_ts = 0.0
    products = load_products()
    return jsonify({"success": True, "message": f"Products cache refreshed. Loaded {len(products)} products."})


@app.route("/api/revalidate", methods=["POST"])
def revalidate_cache():
    """Instant cache-clear webhook called by admin-dashboard after product changes."""
    expected = os.environ.get("REVALIDATE_SECRET", "").strip()
    provided = (request.headers.get("x-revalidate-secret") or "").strip()
    if not expected:
        return jsonify({"ok": False, "error": "REVALIDATE_SECRET is not configured."}), 500
    if not provided or not hmac.compare_digest(provided, expected):
        return jsonify({"ok": False, "error": "Invalid revalidation secret."}), 401

    global _products_cache, _supabase_products_cache, _supabase_cache_ts
    with _cache_lock:
        _products_cache = None
        _supabase_products_cache = None
        _supabase_cache_ts = 0.0
    products = load_products()
    return jsonify({
        "ok": True,
        "count": len(products),
        "revalidated": ["/", "/catalogue", "/products", "/ups", "/inverters", "/stabilizers"],
        "timestamp": datetime.utcnow().isoformat(),
    })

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
        seller = data.get("seller", "N/A")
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