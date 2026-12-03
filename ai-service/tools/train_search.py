"""Train search tool — distance-based fare estimation for Indian Railways with real train data.

Uses public fare formulas + station coordinates to estimate fares.
Includes real train names, numbers, and route paths with intermediate stations.
Returns clearly-labelled estimates with IRCTC booking links.
"""

import logging
import math
from typing import Optional

from schemas.train import TrainRecommendation, TrainRecommendations
from schemas.planner import TripRequirements
from tools.date_utils import calculate_trip_dates
from tools.trip_math import travellers_of

logger = logging.getLogger(__name__)

# ============================================================
# STATION DATABASE (major cities — extendable)
# ============================================================
# Format: "city_name_lowercase" -> {"code": "STN_CODE", "name": "Station Name", "lat": x, "lon": y}
STATION_DB = {
    # Metros
    "mumbai": {"code": "CSTM", "name": "Mumbai CSMT", "lat": 18.9398, "lon": 72.8355},
    "bombay": {"code": "CSTM", "name": "Mumbai CSMT", "lat": 18.9398, "lon": 72.8355},
    "delhi": {"code": "NDLS", "name": "New Delhi", "lat": 28.6419, "lon": 77.2205},
    "new delhi": {"code": "NDLS", "name": "New Delhi", "lat": 28.6419, "lon": 77.2205},
    "bangalore": {"code": "SBC", "name": "Bangalore City", "lat": 12.9762, "lon": 77.5713},
    "bengaluru": {"code": "SBC", "name": "Bangalore City", "lat": 12.9762, "lon": 77.5713},
    "hyderabad": {"code": "SC", "name": "Secunderabad", "lat": 17.4401, "lon": 78.4983},
    "chennai": {"code": "MAS", "name": "Chennai Central", "lat": 13.0825, "lon": 80.2750},
    "madras": {"code": "MAS", "name": "Chennai Central", "lat": 13.0825, "lon": 80.2750},
    "kolkata": {"code": "HWH", "name": "Howrah", "lat": 22.5851, "lon": 88.3468},
    "calcutta": {"code": "HWH", "name": "Howrah", "lat": 22.5851, "lon": 88.3468},
    "pune": {"code": "PUNE", "name": "Pune Junction", "lat": 18.5289, "lon": 73.8745},
    "ahmedabad": {"code": "ADI", "name": "Ahmedabad Junction", "lat": 23.0222, "lon": 72.5848},
    "jaipur": {"code": "JP", "name": "Jaipur Junction", "lat": 26.9196, "lon": 75.7878},
    "kochi": {"code": "ERS", "name": "Ernakulam Junction", "lat": 9.9816, "lon": 76.2999},
    "cochin": {"code": "ERS", "name": "Ernakulam Junction", "lat": 9.9816, "lon": 76.2999},

    # Goa
    "goa": {"code": "MAO", "name": "Madgaon", "lat": 15.2894, "lon": 73.9825},
    "panaji": {"code": "MAO", "name": "Madgaon", "lat": 15.2894, "lon": 73.9825},
    "north goa": {"code": "THVM", "name": "Thivim", "lat": 15.6125, "lon": 73.7325},
    "south goa": {"code": "MAO", "name": "Madgaon", "lat": 15.2894, "lon": 73.9825},
    "mopa": {"code": "MAO", "name": "Madgaon", "lat": 15.2894, "lon": 73.9825},

    # Hill stations / North
    "manali": {"code": "JOG", "name": "Joginder Nagar", "lat": 32.0500, "lon": 76.8000},
    "kullu": {"code": "JOG", "name": "Joginder Nagar", "lat": 32.0500, "lon": 76.8000},
    "shimla": {"code": "SML", "name": "Shimla", "lat": 31.1048, "lon": 77.1734},
    "dharamshala": {"code": "KGR", "name": "Kangra", "lat": 32.1000, "lon": 76.2700},
    "leh": {"code": "LEH", "name": "Leh", "lat": 34.1526, "lon": 77.5770},
    "ladakh": {"code": "LEH", "name": "Leh", "lat": 34.1526, "lon": 77.5770},
    "srinagar": {"code": "SINA", "name": "Srinagar", "lat": 34.0837, "lon": 74.7973},
    "jammu": {"code": "JAT", "name": "Jammu Tawi", "lat": 32.7186, "lon": 74.8580},
    "amritsar": {"code": "ASR", "name": "Amritsar Junction", "lat": 31.6340, "lon": 74.8723},
    "chandigarh": {"code": "CDG", "name": "Chandigarh Junction", "lat": 30.7333, "lon": 76.7794},
    "dehradun": {"code": "DDN", "name": "Dehradun", "lat": 30.3165, "lon": 78.0322},
    "rishikesh": {"code": "RKSH", "name": "Rishikesh", "lat": 30.1034, "lon": 78.2948},
    "haridwar": {"code": "HW", "name": "Haridwar Junction", "lat": 29.9457, "lon": 78.1642},
    "nainital": {"code": "KGM", "name": "Kathgodam", "lat": 29.2669, "lon": 79.5437},

    # Rajasthan
    "udaipur": {"code": "UDZ", "name": "Udaipur City", "lat": 24.5854, "lon": 73.7125},
    "jodhpur": {"code": "JU", "name": "Jodhpur Junction", "lat": 26.2389, "lon": 73.0243},
    "jaisalmer": {"code": "JSM", "name": "Jaisalmer", "lat": 26.9157, "lon": 70.9083},
    "bikaner": {"code": "BKN", "name": "Bikaner Junction", "lat": 28.0229, "lon": 73.3119},
    "ajmer": {"code": "AII", "name": "Ajmer Junction", "lat": 26.4499, "lon": 74.6399},
    "pushkar": {"code": "AII", "name": "Ajmer Junction", "lat": 26.4499, "lon": 74.6399},
    "mount abu": {"code": "ABR", "name": "Abu Road", "lat": 24.4900, "lon": 72.7900},
    "abu": {"code": "ABR", "name": "Abu Road", "lat": 24.4900, "lon": 72.7900},
    "ambaji": {"code": "ABR", "name": "Abu Road", "lat": 24.4900, "lon": 72.7900},

    # UP / Bihar / Central
    "varanasi": {"code": "BSB", "name": "Varanasi Junction", "lat": 25.3176, "lon": 82.9739},
    "banaras": {"code": "BSB", "name": "Varanasi Junction", "lat": 25.3176, "lon": 82.9739},
    "agra": {"code": "AGC", "name": "Agra Cantt", "lat": 27.1767, "lon": 78.0081},
    "lucknow": {"code": "LKO", "name": "Lucknow Charbagh", "lat": 26.8467, "lon": 80.9462},
    "patna": {"code": "PNBE", "name": "Patna Junction", "lat": 25.6100, "lon": 85.1376},
    "bhopal": {"code": "BPL", "name": "Bhopal Junction", "lat": 23.2599, "lon": 77.4126},
    "indore": {"code": "INDB", "name": "Indore Junction", "lat": 22.7196, "lon": 75.8577},
    "nagpur": {"code": "NGP", "name": "Nagpur Junction", "lat": 21.1458, "lon": 79.0882},

    # Gujarat
    "surat": {"code": "ST", "name": "Surat", "lat": 21.1702, "lon": 72.8311},
    "vadodara": {"code": "BRC", "name": "Vadodara Junction", "lat": 22.3072, "lon": 73.1812},
    "rajkot": {"code": "RJT", "name": "Rajkot Junction", "lat": 22.3039, "lon": 70.8022},
    "gandhinagar": {"code": "GNC", "name": "Gandhinagar Capital", "lat": 23.2156, "lon": 72.6369},
    "bhavnagar": {"code": "BVC", "name": "Bhavnagar Terminus", "lat": 21.7645, "lon": 72.1519},
    "jamnagar": {"code": "JAM", "name": "Jamnagar", "lat": 22.4707, "lon": 70.0577},

    # Maharashtra other
    "aurangabad": {"code": "AWB", "name": "Aurangabad", "lat": 19.8762, "lon": 75.3433},
    "nashik": {"code": "NK", "name": "Nashik Road", "lat": 19.9975, "lon": 73.7898},
    "kolhapur": {"code": "KOP", "name": "Kolhapur", "lat": 16.7050, "lon": 74.2433},

    # South
    "coimbatore": {"code": "CBE", "name": "Coimbatore Junction", "lat": 11.0168, "lon": 76.9558},
    "madurai": {"code": "MDU", "name": "Madurai Junction", "lat": 9.9252, "lon": 78.1198},
    "trichy": {"code": "TPJ", "name": "Tiruchirappalli Junction", "lat": 10.7905, "lon": 78.7047},
    "tiruchirappalli": {"code": "TPJ", "name": "Tiruchirappalli Junction", "lat": 10.7905, "lon": 78.7047},
    "thiruvananthapuram": {"code": "TVC", "name": "Thiruvananthapuram Central", "lat": 8.5241, "lon": 76.9366},
    "trivandrum": {"code": "TVC", "name": "Thiruvananthapuram Central", "lat": 8.5241, "lon": 76.9366},
    "mangalore": {"code": "MAQ", "name": "Mangalore Central", "lat": 12.8748, "lon": 74.8427},
    "mysore": {"code": "MYS", "name": "Mysore Junction", "lat": 12.2958, "lon": 76.6394},
    "mysuru": {"code": "MYS", "name": "Mysore Junction", "lat": 12.2958, "lon": 76.6394},
    "visakhapatnam": {"code": "VSKP", "name": "Visakhapatnam Junction", "lat": 17.6868, "lon": 83.2185},
    "vizag": {"code": "VSKP", "name": "Visakhapatnam Junction", "lat": 17.6868, "lon": 83.2185},
    "bhubaneswar": {"code": "BBS", "name": "Bhubaneswar", "lat": 20.2961, "lon": 85.8245},

    # Northeast
    "guwahati": {"code": "GHY", "name": "Guwahati", "lat": 26.1445, "lon": 91.7362},
    "shillong": {"code": "GHY", "name": "Guwahati", "lat": 26.1445, "lon": 91.7362},

    # States/regions -> gateway station
    "kerala": {"code": "ERS", "name": "Ernakulam Junction", "lat": 9.9816, "lon": 76.2999},
    "rajasthan": {"code": "JP", "name": "Jaipur Junction", "lat": 26.9196, "lon": 75.7878},
    "himachal": {"code": "SML", "name": "Shimla", "lat": 31.1048, "lon": 77.1734},
    "himachal pradesh": {"code": "SML", "name": "Shimla", "lat": 31.1048, "lon": 77.1734},
    "uttarakhand": {"code": "DDN", "name": "Dehradun", "lat": 30.3165, "lon": 78.0322},
    "sikkim": {"code": "NJP", "name": "New Jalpaiguri", "lat": 26.6833, "lon": 88.4500},
    "bagdogra": {"code": "NJP", "name": "New Jalpaiguri", "lat": 26.6833, "lon": 88.4500},
    "darjeeling": {"code": "NJP", "name": "New Jalpaiguri", "lat": 26.6833, "lon": 88.4500},
    "northeast": {"code": "GHY", "name": "Guwahati", "lat": 26.1445, "lon": 91.7362},
}

# ============================================================
# REAL TRAIN ROUTES DATABASE
# ============================================================
# Format: (origin_code, dest_code) -> list of trains with route info
# Each train: number, name, type, intermediate_stations, departure_time, arrival_time
TRAIN_ROUTES = {
    # Mumbai -> Goa
    ("CSTM", "MAO"): [
        {"number": "12051", "name": "Jan Shatabdi Express", "type": "Jan Shatabdi", "intermediate": ["Dadar", "Panvel", "Roha", "Mangaon", "Khed", "Ratnagiri", "Kankavali", "Sindhudurg", "Madgaon"], "dep": "05:10", "arr": "12:30"},
        {"number": "10103", "name": "Mandovi Express", "type": "Express", "intermediate": ["Dadar", "Panvel", "Roha", "Mangaon", "Khed", "Chiplun", "Ratnagiri", "Kankavali", "Sindhudurg", "Madgaon"], "dep": "00:10", "arr": "10:20"},
        {"number": "12133", "name": "Mumbai CSMT - Madgaon SF Express", "type": "Superfast", "intermediate": ["Dadar", "Panvel", "Roha", "Mangaon", "Khed", "Ratnagiri", "Kankavali", "Madgaon"], "dep": "23:05", "arr": "06:45"},
    ],
    ("MAO", "CSTM"): [
        {"number": "12052", "name": "Jan Shatabdi Express", "type": "Jan Shatabdi", "intermediate": ["Thivim", "Kankavali", "Ratnagiri", "Khed", "Mangaon", "Roha", "Panvel", "Dadar"], "dep": "14:30", "arr": "22:00"},
        {"number": "10104", "name": "Mandovi Express", "type": "Express", "intermediate": ["Thivim", "Kankavali", "Ratnagiri", "Khed", "Mangaon", "Roha", "Panvel", "Dadar"], "dep": "12:00", "arr": "22:15"},
        {"number": "12134", "name": "Madgaon - Mumbai CSMT SF Express", "type": "Superfast", "intermediate": ["Thivim", "Kankavali", "Ratnagiri", "Khed", "Mangaon", "Roha", "Panvel", "Dadar"], "dep": "17:30", "arr": "01:20"},
    ],

    # Delhi -> Mumbai
    ("NDLS", "CSTM"): [
        {"number": "12951", "name": "Mumbai Rajdhani Express", "type": "Rajdhani", "intermediate": ["Kota", "Ratlam", "Vadodara", "Surat"], "dep": "16:55", "arr": "08:35"},
        {"number": "12953", "name": "August Kranti Rajdhani", "type": "Rajdhani", "intermediate": ["Kota", "Ratlam", "Vadodara", "Surat"], "dep": "17:50", "arr": "10:05"},
        {"number": "12137", "name": "Punjab Mail", "type": "Mail/Express", "intermediate": ["New Delhi", "Mathura", "Agra", "Gwalior", "Jhansi", "Bhopal", "Itarsi", "Khandwa", "Bhusawal", "Nasik Road", "Kalyan"], "dep": "19:30", "arr": "23:45"},
    ],
    ("CSTM", "NDLS"): [
        {"number": "12952", "name": "Mumbai Rajdhani Express", "type": "Rajdhani", "intermediate": ["Surat", "Vadodara", "Ratlam", "Kota"], "dep": "16:00", "arr": "08:15"},
        {"number": "12954", "name": "August Kranti Rajdhani", "type": "Rajdhani", "intermediate": ["Surat", "Vadodara", "Ratlam", "Kota"], "dep": "17:40", "arr": "10:25"},
        {"number": "12138", "name": "Punjab Mail", "type": "Mail/Express", "intermediate": ["Kalyan", "Nasik Road", "Bhusawal", "Khandwa", "Itarsi", "Bhopal", "Jhansi", "Gwalior", "Agra", "Mathura"], "dep": "19:35", "arr": "23:50"},
    ],

    # Delhi -> Goa
    ("NDLS", "MAO"): [
        {"number": "12449", "name": "Goa Sampark Kranti Express", "type": "Sampark Kranti", "intermediate": ["Kota", "Ratlam", "Vadodara", "Surat", "Panvel", "Roha", "Ratnagiri", "Madgaon"], "dep": "15:00", "arr": "18:30"},
        {"number": "12779", "name": "Goa Express", "type": "Express", "intermediate": ["Mathura", "Agra", "Gwalior", "Jhansi", "Bhopal", "Itarsi", "Nagpur", "Balharshah", "Secunderabad", "Guntakal", "Hubli", "Londa"], "dep": "15:15", "arr": "22:45"},
    ],
    ("MAO", "NDLS"): [
        {"number": "12450", "name": "Goa Sampark Kranti Express", "type": "Sampark Kranti", "intermediate": ["Thivim", "Ratnagiri", "Roha", "Panvel", "Surat", "Vadodara", "Ratlam", "Kota"], "dep": "08:00", "arr": "12:30"},
        {"number": "12780", "name": "Goa Express", "type": "Express", "intermediate": ["Londa", "Hubli", "Guntakal", "Secunderabad", "Balharshah", "Nagpur", "Itarsi", "Bhopal", "Jhansi", "Gwalior", "Agra", "Mathura"], "dep": "10:30", "arr": "18:15"},
    ],

    # Delhi -> Bangalore
    ("NDLS", "SBC"): [
        {"number": "12627", "name": "Karnataka Express", "type": "Express", "intermediate": ["Mathura", "Agra", "Gwalior", "Jhansi", "Bhopal", "Itarsi", "Nagpur", "Balharshah", "Kazipet", "Secunderabad", "Kacheguda", "Gooty", "Dharmavaram"], "dep": "20:50", "arr": "08:40"},
        {"number": "12649", "name": "Sampark Kranti Express", "type": "Sampark Kranti", "intermediate": ["Kota", "Ratlam", "Vadodara", "Surat", "Kalyan", "Pune", "Solapur", "Gulbarga", "Wadi"], "dep": "19:45", "arr": "07:15"},
    ],
    ("SBC", "NDLS"): [
        {"number": "12628", "name": "Karnataka Express", "type": "Express", "intermediate": ["Dharmavaram", "Gooty", "Kacheguda", "Secunderabad", "Kazipet", "Balharshah", "Nagpur", "Itarsi", "Bhopal", "Jhansi", "Gwalior", "Agra", "Mathura"], "dep": "19:15", "arr": "07:00"},
        {"number": "12650", "name": "Sampark Kranti Express", "type": "Sampark Kranti", "intermediate": ["Wadi", "Gulbarga", "Solapur", "Pune", "Kalyan", "Surat", "Vadodara", "Ratlam", "Kota"], "dep": "19:00", "arr": "06:45"},
    ],

    # Delhi -> Chennai
    ("NDLS", "MAS"): [
        {"number": "12621", "name": "Tamil Nadu Express", "type": "Superfast", "intermediate": ["Kanpur", "Prayagraj", "Mughalsarai", "Gaya", "Koderma", "Dhanbad", "Asansol", "Durgapur", "Howrah", "Kharagpur", "Balasore", "Bhadrak", "Cuttack", "Bhubaneswar", "Khurda Road", "Puri", "Vizianagaram", "Visakhapatnam", "Rajahmundry", "Vijayawada", "Gudur"], "dep": "22:55", "arr": "10:10"},
        {"number": "12433", "name": "Rajdhani Express", "type": "Rajdhani", "intermediate": ["Kanpur", "Prayagraj", "Mughalsarai", "Gaya", "Koderma", "Dhanbad", "Asansol", "Durgapur", "Howrah", "Kharagpur", "Balasore", "Bhadrak", "Cuttack", "Bhubaneswar", "Khurda Road"], "dep": "16:10", "arr": "05:20"},
    ],
    ("MAS", "NDLS"): [
        {"number": "12622", "name": "Tamil Nadu Express", "type": "Superfast", "intermediate": ["Gudur", "Vijayawada", "Rajahmundry", "Visakhapatnam", "Vizianagaram", "Puri", "Khurda Road", "Bhubaneswar", "Cuttack", "Bhadrak", "Balasore", "Kharagpur", "Howrah", "Durgapur", "Asansol", "Dhanbad", "Koderma", "Gaya", "Mughalsarai", "Prayagraj", "Kanpur"], "dep": "22:15", "arr": "09:30"},
        {"number": "12434", "name": "Rajdhani Express", "type": "Rajdhani", "intermediate": ["Khurda Road", "Bhubaneswar", "Cuttack", "Bhadrak", "Balasore", "Kharagpur", "Howrah", "Durgapur", "Asansol", "Dhanbad", "Koderma", "Gaya", "Mughalsarai", "Prayagraj", "Kanpur"], "dep": "06:10", "arr": "18:55"},
    ],

    # Mumbai -> Bangalore
    ("CSTM", "SBC"): [
        {"number": "11013", "name": "Coimbatore Express", "type": "Express", "intermediate": ["Kalyan", "Pune", "Solapur", "Gulbarga", "Wadi", "Raichur", "Guntakal", "Dharmavaram"], "dep": "22:30", "arr": "13:45"},
        {"number": "16507", "name": "Jodhpur Express", "type": "Express", "intermediate": ["Kalyan", "Pune", "Solapur", "Gulbarga", "Wadi", "Raichur", "Guntakal"], "dep": "14:30", "arr": "06:30"},
    ],
    ("SBC", "CSTM"): [
        {"number": "11014", "name": "Coimbatore Express", "type": "Express", "intermediate": ["Dharmavaram", "Guntakal", "Raichur", "Wadi", "Gulbarga", "Solapur", "Pune", "Kalyan"], "dep": "21:00", "arr": "12:30"},
        {"number": "16508", "name": "Jodhpur Express", "type": "Express", "intermediate": ["Guntakal", "Raichur", "Wadi", "Gulbarga", "Solapur", "Pune", "Kalyan"], "dep": "11:30", "arr": "03:15"},
    ],

    # Mumbai -> Ahmedabad
    ("CSTM", "ADI"): [
        {"number": "12933", "name": "Karnavati Express", "type": "Superfast", "intermediate": ["Dadar", "Borivali", "Vapi", "Surat", "Bharuch", "Vadodara"], "dep": "14:05", "arr": "21:25"},
        {"number": "12901", "name": "Gujarat Mail", "type": "Mail/Express", "intermediate": ["Dadar", "Borivali", "Vapi", "Surat", "Bharuch", "Vadodara"], "dep": "22:30", "arr": "06:15"},
        {"number": "12009", "name": "Shatabdi Express", "type": "Shatabdi", "intermediate": ["Borivali", "Surat", "Vadodara"], "dep": "06:00", "arr": "12:30"},
    ],
    ("ADI", "CSTM"): [
        {"number": "12934", "name": "Karnavati Express", "type": "Superfast", "intermediate": ["Vadodara", "Bharuch", "Surat", "Vapi", "Borivali", "Dadar"], "dep": "05:30", "arr": "12:45"},
        {"number": "12902", "name": "Gujarat Mail", "type": "Mail/Express", "intermediate": ["Vadodara", "Bharuch", "Surat", "Vapi", "Borivali", "Dadar"], "dep": "21:25", "arr": "05:10"},
        {"number": "12010", "name": "Shatabdi Express", "type": "Shatabdi", "intermediate": ["Vadodara", "Surat", "Borivali"], "dep": "14:30", "arr": "21:10"},
    ],

    # Delhi -> Jaipur
    ("NDLS", "JP"): [
        {"number": "12015", "name": "Shatabdi Express", "type": "Shatabdi", "intermediate": ["Gurgaon", "Rewari", "Alwar"], "dep": "06:05", "arr": "10:35"},
        {"number": "12955", "name": "Jaipur Superfast", "type": "Superfast", "intermediate": ["Gurgaon", "Rewari", "Alwar"], "dep": "16:15", "arr": "21:10"},
        {"number": "12957", "name": "Swarn Jayanti Rajdhani", "type": "Rajdhani", "intermediate": ["Gurgaon", "Rewari", "Alwar"], "dep": "19:40", "arr": "23:55"},
    ],
    ("JP", "NDLS"): [
        {"number": "12016", "name": "Shatabdi Express", "type": "Shatabdi", "intermediate": ["Alwar", "Rewari", "Gurgaon"], "dep": "06:00", "arr": "10:30"},
        {"number": "12956", "name": "Jaipur Superfast", "type": "Superfast", "intermediate": ["Alwar", "Rewari", "Gurgaon"], "dep": "06:15", "arr": "11:10"},
        {"number": "12958", "name": "Swarn Jayanti Rajdhani", "type": "Rajdhani", "intermediate": ["Alwar", "Rewari", "Gurgaon"], "dep": "17:40", "arr": "22:30"},
    ],

    # Delhi -> Amritsar
    ("NDLS", "ASR"): [
        {"number": "12029", "name": "Swarn Shatabdi Express", "type": "Shatabdi", "intermediate": ["Ambala", "Ludhiana", "Jalandhar"], "dep": "07:20", "arr": "13:45"},
        {"number": "12013", "name": "Shatabdi Express", "type": "Shatabdi", "intermediate": ["Ambala", "Ludhiana", "Jalandhar"], "dep": "16:30", "arr": "22:45"},
    ],
    ("ASR", "NDLS"): [
        {"number": "12030", "name": "Swarn Shatabdi Express", "type": "Shatabdi", "intermediate": ["Jalandhar", "Ludhiana", "Ambala"], "dep": "05:10", "arr": "11:25"},
        {"number": "12014", "name": "Shatabdi Express", "type": "Shatabdi", "intermediate": ["Jalandhar", "Ludhiana", "Ambala"], "dep": "16:50", "arr": "22:55"},
    ],

    # Chennai -> Bangalore
    ("MAS", "SBC"): [
        {"number": "12007", "name": "Shatabdi Express", "type": "Shatabdi", "intermediate": ["Kanchipuram", "Tirupati", "Kuppam"], "dep": "06:00", "arr": "10:50"},
        {"number": "12609", "name": "Mysore Shatabdi", "type": "Shatabdi", "intermediate": ["Kanchipuram", "Tirupati", "Kuppam"], "dep": "14:00", "arr": "18:50"},
    ],
    ("SBC", "MAS"): [
        {"number": "12008", "name": "Shatabdi Express", "type": "Shatabdi", "intermediate": ["Kuppam", "Tirupati", "Kanchipuram"], "dep": "06:00", "arr": "10:50"},
        {"number": "12610", "name": "Mysore Shatabdi", "type": "Shatabdi", "intermediate": ["Kuppam", "Tirupati", "Kanchipuram"], "dep": "14:00", "arr": "18:50"},
    ],

    # Delhi -> Varanasi
    ("NDLS", "BSB"): [
        {"number": "12581", "name": "Banaras SF Express", "type": "Superfast", "intermediate": ["Kanpur", "Prayagraj"], "dep": "20:45", "arr": "06:30"},
        {"number": "12559", "name": "Shiv Ganga Express", "type": "Superfast", "intermediate": ["Kanpur", "Prayagraj"], "dep": "20:05", "arr": "05:50"},
    ],
    ("BSB", "NDLS"): [
        {"number": "12582", "name": "Banaras SF Express", "type": "Superfast", "intermediate": ["Prayagraj", "Kanpur"], "dep": "15:45", "arr": "01:20"},
        {"number": "12560", "name": "Shiv Ganga Express", "type": "Superfast", "intermediate": ["Prayagraj", "Kanpur"], "dep": "16:00", "arr": "01:45"},
    ],

    # Mumbai -> Pune
    ("CSTM", "PUNE"): [
        {"number": "12125", "name": "Pragati Express", "type": "Superfast", "intermediate": ["Dadar", "Kalyan", "Karjat", "Lonavala"], "dep": "16:25", "arr": "19:45"},
        {"number": "11007", "name": "Deccan Express", "type": "Express", "intermediate": ["Dadar", "Kalyan", "Karjat", "Lonavala"], "dep": "07:00", "arr": "10:15"},
        {"number": "12025", "name": "Shatabdi Express", "type": "Shatabdi", "intermediate": ["Dadar", "Kalyan", "Lonavala"], "dep": "17:50", "arr": "20:45"},
    ],
    ("PUNE", "CSTM"): [
        {"number": "12126", "name": "Pragati Express", "type": "Superfast", "intermediate": ["Lonavala", "Karjat", "Kalyan", "Dadar"], "dep": "06:15", "arr": "09:30"},
        {"number": "11008", "name": "Deccan Express", "type": "Express", "intermediate": ["Lonavala", "Karjat", "Kalyan", "Dadar"], "dep": "15:15", "arr": "18:30"},
        {"number": "12026", "name": "Shatabdi Express", "type": "Shatabdi", "intermediate": ["Lonavala", "Kalyan", "Dadar"], "dep": "15:50", "arr": "18:45"},
    ],
}


# ============================================================
# FARE RATES (INR per km) — approximate public rates
# ============================================================
CLASS_RATES = {
    "SL": 0.65,      # Sleeper
    "3AC": 1.70,     # 3 Tier AC
    "2AC": 2.50,     # 2 Tier AC
    "1AC": 4.50,     # 1 Tier AC
    "CC": 1.20,      # Chair Car (day trains)
    "EC": 2.00,      # Executive Chair Car
}

# Base charges per class (reservation + superfast + GST approx)
CLASS_BASE_CHARGES = {
    "SL": 40,
    "3AC": 120,
    "2AC": 180,
    "1AC": 300,
    "CC": 80,
    "EC": 150,
}

# Minimum distance for fare calculation
MIN_DISTANCE_KM = 100

# Average train speed for duration estimation (km/h)
AVG_TRAIN_SPEED_KMPH = 55

# Classes to offer by default (budget-friendly first)
DEFAULT_CLASSES = ["SL", "3AC", "2AC"]


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance between two points in km."""
    R = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)

    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * R * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _normalise_city(value: str) -> str:
    """Lowercase and strip common decorations from a city string."""
    import re
    cleaned = value.strip().lower()
    cleaned = re.split(r"[,/(|&]", cleaned, maxsplit=1)[0]
    cleaned = re.sub(r"\b(airport|station|railway|junction|city|india|the|and|temple|temples|shrine|shrines|place|places|dest|destinations)\b", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .-")
    return cleaned


def get_station_info(city_or_station: str) -> Optional[dict]:
    """Resolve a city/station name to station info from our database."""
    if not city_or_station:
        return None

    normalised = _normalise_city(city_or_station)

    # Direct match
    if normalised in STATION_DB:
        return STATION_DB[normalised]

    # Fallback: try each individual word ("abu and ambaji temples" -> "abu" -> ABR).
    for word in normalised.split():
        if word in STATION_DB:
            return STATION_DB[word]

    # Partial match (e.g., "new delhi railway station")
    for key, info in STATION_DB.items():
        if key in normalised or normalised in key:
            return info

    return None


def calculate_distance_km(origin: str, destination: str) -> Optional[float]:
    """Calculate rail distance between two cities (approximate via haversine)."""
    orig_info = get_station_info(origin)
    dest_info = get_station_info(destination)

    if not orig_info or not dest_info:
        return None

    # Haversine gives aerial distance; rail distance is typically 1.1-1.3x
    aerial_km = _haversine_km(
        orig_info["lat"], orig_info["lon"],
        dest_info["lat"], dest_info["lon"]
    )
    rail_km = aerial_km * 1.2  # approximate rail route factor
    return max(rail_km, MIN_DISTANCE_KM)


def estimate_fare(distance_km: float, travel_class: str) -> float:
    """Estimate fare for a given distance and class."""
    rate = CLASS_RATES.get(travel_class, CLASS_RATES["SL"])
    base = CLASS_BASE_CHARGES.get(travel_class, CLASS_BASE_CHARGES["SL"])

    fare = (distance_km * rate) + base
    return round(fare, 2)


def estimate_duration(distance_km: float) -> str:
    """Estimate journey duration from distance."""
    hours = distance_km / AVG_TRAIN_SPEED_KMPH
    h = int(hours)
    m = int((hours - h) * 60)
    if h > 0:
        return f"{h}h {m}m"
    return f"{m}m"


def build_irctc_url(origin: str, destination: str, check_in: str, travel_class: str) -> str:
    """Build IRCTC search URL."""
    from urllib.parse import quote_plus
    orig_info = get_station_info(origin)
    dest_info = get_station_info(destination)

    orig_code = orig_info["code"] if orig_info else origin.upper()[:5]
    dest_code = dest_info["code"] if dest_info else destination.upper()[:5]

    # IRCTC next-gen e-ticketing search URL pattern
    return (
        f"https://www.irctc.co.in/nget/train-search"
        f"?origin={quote_plus(orig_code)}"
        f"&destination={quote_plus(dest_code)}"
        f"&journeyDate={check_in}"
        f"&class={travel_class}"
    )


class TrainSearchError(RuntimeError):
    """Raised when train search cannot proceed (non-recoverable)."""
    def __init__(self, message: str, *, recoverable: bool = False):
        super().__init__(message)
        self.recoverable = recoverable


def _get_matching_trains(orig_code: str, dest_code: str) -> list:
    """Get real train data for a route, checking both directions."""
    # Try direct route
    route = TRAIN_ROUTES.get((orig_code, dest_code))
    if route:
        return route
    # Try reverse route (will swap intermediate stations)
    reverse_route = TRAIN_ROUTES.get((dest_code, orig_code))
    if reverse_route:
        # Return with swapped intermediate stations
        reversed_trains = []
        for train in reverse_route:
            reversed_train = train.copy()
            reversed_train["intermediate"] = list(reversed(train["intermediate"]))
            reversed_trains.append(reversed_train)
        return reversed_trains
    return []


def _estimate_fare_for_train(distance_km: float, travel_class: str, train_type: str) -> float:
    """Estimate fare for a specific train type and class."""
    rate = CLASS_RATES.get(travel_class, CLASS_RATES["SL"])
    base = CLASS_BASE_CHARGES.get(travel_class, CLASS_BASE_CHARGES["SL"])

    # Adjust base fare by train type
    type_multipliers = {
        "Rajdhani": 1.3,
        "Shatabdi": 1.25,
        "Duronto": 1.25,
        "Sampark Kranti": 1.1,
        "Superfast": 1.05,
        "Jan Shatabdi": 1.0,
        "Express": 1.0,
        "Mail/Express": 1.0,
    }
    multiplier = type_multipliers.get(train_type, 1.0)

    fare = (distance_km * rate + base) * multiplier
    return round(fare, 2)


def search_trains(trip_requirements: TripRequirements) -> TrainRecommendations:
    """Generate train options for the trip with real train data where available.

    Returns real train names, numbers, routes with intermediate stations,
    and fare estimates for each class with IRCTC booking links.
    Always succeeds (no live API dependency) — results are marked is_estimate=True.
    """
    if not trip_requirements.destination:
        raise TrainSearchError("A destination is required to search trains.")

    if not trip_requirements.departure:
        raise TrainSearchError("A departure city is required to search trains.")

    # Calculate trip dates
    check_in, check_out = calculate_trip_dates(
        trip_requirements.start_date,
        trip_requirements.end_date,
        trip_requirements.duration_days,
    )

    # Calculate distance
    distance_km = calculate_distance_km(
        trip_requirements.departure,
        trip_requirements.destination
    )

    if distance_km is None:
        # Unknown stations — still return generic estimates
        logger.warning(
            "Unknown station pair: %s -> %s, using generic distance",
            trip_requirements.departure, trip_requirements.destination
        )
        distance_km = 1000  # fallback

    travellers = travellers_of(trip_requirements)

    # Get station info for display
    orig_info = get_station_info(trip_requirements.departure)
    dest_info = get_station_info(trip_requirements.destination)

    orig_name = orig_info["name"] if orig_info else trip_requirements.departure
    dest_name = dest_info["name"] if dest_info else trip_requirements.destination
    orig_code = orig_info["code"] if orig_info else "?"
    dest_code = dest_info["code"] if dest_info else "?"

    # Get real trains for this route
    matching_trains = _get_matching_trains(orig_code, dest_code)

    duration_str = estimate_duration(distance_km)

    # Determine which classes to offer based on travel style / budget
    style = (trip_requirements.travel_style or "").lower()
    budget = trip_requirements.budget or 0
    classes_to_offer = DEFAULT_CLASSES.copy()

    if "luxury" in style or "premium" in style:
        classes_to_offer = ["1AC", "2AC", "3AC"]
    elif "budget" in style or "backpack" in style:
        classes_to_offer = ["SL", "3AC"]
    elif budget > 0:
        per_person_transport_budget = (budget * 0.35) / travellers
        if per_person_transport_budget < 1500:
            classes_to_offer = ["SL", "3AC"]

    trains = []

    if matching_trains:
        # Use real train data
        for train_data in matching_trains:
            train_type = train_data.get("type", "Express")
            intermediate = train_data.get("intermediate", [])
            dep_time = train_data.get("dep", "N/A")
            arr_time = train_data.get("arr", "N/A")

            for travel_class in classes_to_offer:
                price = _estimate_fare_for_train(distance_km, travel_class, train_type)
                booking_url = build_irctc_url(
                    trip_requirements.departure,
                    trip_requirements.destination,
                    check_in,
                    travel_class
                )

                # Format intermediate stations as a readable route string
                route_str = " -> ".join(intermediate) if intermediate else "Direct"

                trains.append(TrainRecommendation(
                    name=f"{train_data['number']} {train_data['name']}",
                    train_number=train_data["number"],
                    departure_station=orig_name,
                    arrival_station=dest_name,
                    departure_time=dep_time,
                    arrival_time=arr_time,
                    duration=duration_str,
                    travel_class=travel_class,
                    price=price,
                    price_total=round(price * travellers, 2),
                    currency="INR",
                    is_estimate=True,
                    booking_url=booking_url,
                    train_type=train_type,
                    intermediate_stations=intermediate,
                    route_description=route_str,
                ))
    else:
        # Fallback to generic class-based estimates
        for travel_class in classes_to_offer:
            price = estimate_fare(distance_km, travel_class)
            booking_url = build_irctc_url(
                trip_requirements.departure,
                trip_requirements.destination,
                check_in,
                travel_class
            )

            class_names = {
                "SL": f"Sleeper Class ({orig_code}-{dest_code})",
                "3AC": f"3AC Express ({orig_code}-{dest_code})",
                "2AC": f"2AC Express ({orig_code}-{dest_code})",
                "1AC": f"1AC Premium ({orig_code}-{dest_code})",
                "CC": f"Chair Car ({orig_code}-{dest_code})",
                "EC": f"Executive Chair Car ({orig_code}-{dest_code})",
            }

            trains.append(TrainRecommendation(
                name=class_names.get(travel_class, f"{travel_class} Class"),
                train_number="EST",
                departure_station=orig_name,
                arrival_station=dest_name,
                departure_time="N/A (varies by train)",
                arrival_time="N/A (varies by train)",
                duration=duration_str,
                travel_class=travel_class,
                price=price,
                price_total=round(price * travellers, 2),
                currency="INR",
                is_estimate=True,
                booking_url=booking_url,
            ))

    return TrainRecommendations(trains=trains)