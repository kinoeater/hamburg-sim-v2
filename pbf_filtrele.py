import argparse
import glob
import json
import math
import os
import zipfile
import osmium

parser = argparse.ArgumentParser()
parser.add_argument("--lat", type=float, default=53.57961)
parser.add_argument("--lon", type=float, default=10.06056)
parser.add_argument("--radius", type=float, default=1.0, help="Yarıçap (km)")
parser.add_argument("--pbf", type=str, default="hamburg-latest.osm.pbf")
parser.add_argument("--out", type=str, default="hamburg_osm.json")
parser.add_argument("--skip-root-aux", action="store_true", help="Kök hamburg_pois/lights/trees dosyalarını ezmeden yalnızca --out dosyasını yaz")
args = parser.parse_args()

PRESET_REGIONS = {
    "hafencity": {"lat": 53.5413, "lon": 9.9921, "radius": 2.0, "label": "HafenCity & Speicherstadt"},
    "eppendorf": {"lat": 53.5915, "lon": 9.9885, "radius": 2.0, "label": "Eppendorf & Winterhude"},
    "st_pauli": {"lat": 53.5535, "lon": 9.9635, "radius": 2.0, "label": "St. Pauli & Sternschanze"},
}

CENTER_LAT = args.lat
CENTER_LON = args.lon
RADIUS_KM = args.radius

d_lat = RADIUS_KM / 111.32
d_lon = RADIUS_KM / (111.32 * math.cos(math.radians(CENTER_LAT)))

MIN_LAT, MAX_LAT = CENTER_LAT - d_lat, CENTER_LAT + d_lat
MIN_LON, MAX_LON = CENTER_LON - d_lon, CENTER_LON + d_lon

# Simülasyonda gerçekten kullanılan StVO levha kodları
RELEVANT_SIGN_PREFIXES = (
    "102", "123", "205", "206",
    "209", "211", "214", "215",
    "220", "224", "267", "274", "282", "293", "301", "306", "330", "331", "332", "333",
    "350-10", "350-20", "450"
)
MANDATORY_SIGN_MAP = {
    "209-10": "mandatory_left",
    "211-10": "mandatory_left",
    "209-20": "mandatory_right",
    "211-20": "mandatory_right",
    "209-30": "mandatory_straight",
    "214-10": "mandatory_straight_left",
    "214-11": "mandatory_straight_left",
    "214-20": "mandatory_straight_right",
    "214-21": "mandatory_straight_right",
    "214-30": "mandatory_left_right",
    "209": "mandatory_right",
    "211": "mandatory_right",
    "214": "mandatory_straight_right",
    "215": "roundabout",
    "350": "zebra_crossing",
    "350-10": "zebra_crossing",
    "350-20": "zebra_crossing",
}
KEEP_SIGN_PROPS = ("vz_nr", "variabler_text", "vz", "azimut", "style_azimut", "aufstell_id")


def in_box(lat, lon):
    return MIN_LAT <= lat <= MAX_LAT and MIN_LON <= lon <= MAX_LON


def is_underground_building(tags):
    try:
        layer = int(str(tags.get("layer", "")).strip(), 10)
    except ValueError:
        layer = 0
    return (
        layer < 0
        or str(tags.get("location", "")).strip().lower() == "underground"
        or str(tags.get("tunnel", "")).strip().lower() == "yes"
    )


def seg_intersects_box(lat1, lon1, lat2, lon2):
    """İki ucu da kutu dışında kalsa bile alandan geçen yol segmentlerini yakalar."""
    if in_box(lat1, lon1) or in_box(lat2, lon2):
        return True
    if max(lat1, lat2) < MIN_LAT or min(lat1, lat2) > MAX_LAT:
        return False
    if max(lon1, lon2) < MIN_LON or min(lon1, lon2) > MAX_LON:
        return False

    dx = lon2 - lon1
    dy = lat2 - lat1
    t0, t1 = 0.0, 1.0
    for p, q in (
        (-dx, lon1 - MIN_LON),
        (dx, MAX_LON - lon1),
        (-dy, lat1 - MIN_LAT),
        (dy, MAX_LAT - lat1),
    ):
        if p == 0:
            if q < 0:
                return False
        else:
            t = q / p
            if p < 0:
                if t > t1:
                    return False
                if t > t0:
                    t0 = t
            else:
                if t < t0:
                    return False
                if t < t1:
                    t1 = t
    return t0 <= t1


def utm32n_to_wgs84(easting, northing):
    """EPSG:25832 (Hamburg UTM Zone 32N) -> WGS84 (lon, lat)"""
    a = 6378137.0
    f = 1.0 / 298.257223563
    e2 = 2 * f - f * f
    e_prime2 = e2 / (1.0 - e2)
    k0 = 0.9996
    lon0 = math.radians(9.0)

    x = easting - 500000.0
    y = northing
    m = y / k0
    mu = m / (a * (1.0 - e2 / 4.0 - 3.0 * e2**2 / 64.0 - 5.0 * e2**3 / 256.0))

    e1 = (1.0 - math.sqrt(1.0 - e2)) / (1.0 + math.sqrt(1.0 - e2))
    phi1 = (
        mu
        + (3.0 * e1 / 2.0 - 27.0 * e1**3 / 32.0) * math.sin(2.0 * mu)
        + (21.0 * e1**2 / 16.0 - 55.0 * e1**4 / 32.0) * math.sin(4.0 * mu)
        + (151.0 * e1**3 / 96.0) * math.sin(6.0 * mu)
        + (1097.0 * e1**4 / 512.0) * math.sin(8.0 * mu)
    )

    sin_phi1 = math.sin(phi1)
    cos_phi1 = math.cos(phi1)
    tan_phi1 = math.tan(phi1)

    c1 = e_prime2 * cos_phi1**2
    t1 = tan_phi1**2
    n1 = a / math.sqrt(1.0 - e2 * sin_phi1**2)
    r1 = a * (1.0 - e2) / ((1.0 - e2 * sin_phi1**2) ** 1.5)
    d = x / (n1 * k0)

    lat = phi1 - (n1 * tan_phi1 / r1) * (
        d**2 / 2.0
        - (5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1**2 - 9.0 * e_prime2) * d**4 / 24.0
        + (61.0 + 90.0 * t1 + 298.0 * c1 + 45.0 * t1**2 - 252.0 * e_prime2 - 3.0 * c1**2) * d**6 / 720.0
    )
    lon = lon0 + (
        d
        - (1.0 + 2.0 * t1 + c1) * d**3 / 6.0
        + (5.0 - 2.0 * c1 + 28.0 * t1 - 3.0 * c1**2 + 8.0 * e_prime2 + 24.0 * t1**2) * d**5 / 120.0
    ) / cos_phi1

    return math.degrees(lon), math.degrees(lat)


def normalize_lon_lat(x, y):
    if abs(x) > 180.0 or abs(y) > 90.0:
        return utm32n_to_wgs84(x, y)
    if x > 40.0 and y < 20.0:
        return y, x
    return x, y


def parse_lane_movements(raw):
    if raw is None:
        return None
    result = []
    for lane in str(raw).split("|"):
        cleaned = lane.strip().lower()
        if not cleaned or cleaned == "none":
            result.append([])
        else:
            result.append([m.strip() for m in cleaned.split(";") if m.strip()])
    return result


def get_lane_data(tags):
    oneway = str(tags.get("oneway", "no")).strip().lower()
    is_forward_only = oneway in ("yes", "1", "true") or tags.get("junction") == "roundabout" or tags.get("highway") == "motorway"
    is_reverse_only = oneway in ("-1", "reverse")
    is_bidirectional = not is_forward_only and not is_reverse_only

    def parse_lane_count(value):
        try:
            count = int(value)
        except (TypeError, ValueError):
            return None
        return count if count > 0 else None

    total_lane_count = parse_lane_count(tags.get("lanes"))
    explicit_counts = {
        direction: parse_lane_count(tags.get(f"lanes:{direction}"))
        for direction in ("forward", "backward")
    }
    if total_lane_count is None:
        tagged_counts = [count for count in explicit_counts.values() if count is not None]
        if len(tagged_counts) == 2:
            total_lane_count = sum(tagged_counts)

    result = {}
    for direction in ("forward", "backward"):
        turn_key = f"turn:lanes:{direction}"
        count_key = f"lanes:{direction}"

        raw = tags.get(turn_key)
        if raw is None:
            if is_forward_only and direction == "forward":
                raw = tags.get("turn:lanes")
            elif is_reverse_only and direction == "backward":
                raw = tags.get("turn:lanes")

        movements = parse_lane_movements(raw)

        lane_count = explicit_counts[direction]
        if lane_count is None:
            if is_forward_only and direction == "forward":
                lane_count = total_lane_count
            elif is_reverse_only and direction == "backward":
                lane_count = total_lane_count
            elif is_bidirectional and total_lane_count is not None:
                other_direction = "backward" if direction == "forward" else "forward"
                other_count = explicit_counts[other_direction]
                if other_count is not None:
                    lane_count = max(0, total_lane_count - other_count) or None
                elif total_lane_count % 2 == 0:
                    lane_count = total_lane_count // 2

        result[direction] = {
            "laneCount": lane_count,
            "movements": movements,
            "source": turn_key if tags.get(turn_key) else ("turn:lanes" if raw is not None else None),
            "hasTurnData": movements is not None,
            "countMatches": (
                None if movements is None or lane_count is None
                else len(movements) == lane_count
            ),
        }
    return result


MARKET_BRANDS = ("rewe", "edeka", "lidl", "aldi", "penny", "netto", "kaufland")


def classify_poi_category(tags):
    name = str(tags.get("name", "")).strip()
    if not name:
        return None, None
    name_low = name.lower()
    shop = str(tags.get("shop", "")).strip().lower()
    amenity = str(tags.get("amenity", "")).strip().lower()
    cuisine = str(tags.get("cuisine", "")).strip().lower()
    railway = str(tags.get("railway", "")).strip().lower()

    if any(k in cuisine for k in ("kebab", "turkish", "doner", "döner")) or any(k in name_low for k in ("döner", "doner", "kebab", "kebap")):
        return "doner", name
    if railway in ("station", "subway_entrance"):
        return "station", name
    if amenity == "pharmacy":
        return "pharmacy", name
    if amenity == "place_of_worship":
        return "worship", name
    if amenity in ("school", "kindergarten"):
        return "school", name
    if shop == "bakery":
        return "bakery", name
    if shop == "supermarket" or any(b in name_low for b in MARKET_BRANDS):
        return "market", name
    return None, None


def deduplicate_pois(raw_pois, center_lat=CENTER_LAT, min_dist_m=35.0):
    cos_lat = math.cos(math.radians(center_lat))
    kept = []
    for poi in raw_pois:
        name_key = poi["name"].strip().lower()
        is_dup = False
        for existing in kept:
            if existing["name"].strip().lower() != name_key:
                continue
            d_m = math.hypot(
                (poi["lat"] - existing["lat"]) * 111320.0,
                (poi["lon"] - existing["lon"]) * 111320.0 * cos_lat,
            )
            if d_m < min_dist_m:
                is_dup = True
                break
        if not is_dup:
            kept.append(poi)
    return kept


class HamburgFilter(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.elements = []
        self.pois = []
        self.way_geometry_by_id = {}

    def node(self, n):
        if not n.location.valid():
            return
        lat, lon = n.location.lat, n.location.lon
        if not in_box(lat, lon):
            return

        tags = {t.k: t.v for t in n.tags}
        poi_cat, poi_name = classify_poi_category(tags)
        if poi_cat:
            entry = {
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "name": poi_name,
                "category": poi_cat,
            }
            if poi_cat == "worship" and tags.get("religion"):
                entry["religion"] = str(tags.get("religion")).strip().lower()
            self.pois.append(entry)

        hw = tags.get("highway", "")
        am = tags.get("amenity", "")
        hc = tags.get("healthcare", "")
        pt = tags.get("public_transport", "")
        shop = tags.get("shop", "")
        rw = tags.get("railway", "")
        st = tags.get("station", "")
        leis = tags.get("leisure", "")

        is_traffic_node = (
            hw in {"traffic_signals", "stop", "give_way", "crossing", "bus_stop"}
            or "crossing" in tags
            or "traffic_sign" in tags
            or pt in {"platform", "stop_position"}
        )
        is_poi_node = (
            am in {
                "school", "kindergarten", "hospital", "clinic",
                "place_of_worship", "fuel", "vehicle_inspection",
                "pharmacy", "bank",
            }
            or hc in {"hospital", "clinic"}
            or shop in {
                "supermarket", "convenience", "chemist", "drugstore", "bakery",
                "mall", "department_store", "wholesale", "doityourself",
            }
            or rw in {"station", "subway_entrance", "halt"}
            or st in {"subway", "light_rail"}
            or leis in {"playground", "park"}
        )

        if is_traffic_node or is_poi_node:
            if is_traffic_node:
                node_tags = tags
            else:
                poi_tag_keys = ("name", "brand", "shop", "amenity", "railway", "station", "leisure", "religion", "operator")
                node_tags = {k: tags[k] for k in poi_tag_keys if k in tags}
            self.elements.append({
                "type": "node",
                "id": n.id,
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "tags": node_tags,
            })

    def way(self, w):
        tags = {t.k: t.v for t in w.tags}
        is_building = "building" in tags or "building:part" in tags
        rw_val = tags.get("railway", "")
        layer_raw = tags.get("layer")
        try:
            is_neg_layer = layer_raw is not None and float(layer_raw) < 0
        except (TypeError, ValueError):
            is_neg_layer = False
        is_surface_railway = (
            rw_val in {"rail", "light_rail", "subway", "tram", "narrow_gauge"}
            and tags.get("tunnel") != "yes"
            and tags.get("location") != "underground"
            and not is_neg_layer
        )
        is_water = (
            tags.get("natural") == "water"
            or "water" in tags
            or tags.get("waterway") in {"river", "canal", "stream"}
            or tags.get("landuse") in {"reservoir", "basin"}
        )
        keep_element = (
            (is_building and not is_underground_building(tags))
            or "highway" in tags
            or "cycleway" in tags
            or "cycleway:left" in tags
            or "cycleway:right" in tags
            or "cycleway:both" in tags
            or tags.get("bicycle") == "designated"
            or tags.get("junction") == "roundabout"
            or tags.get("amenity") in {"school", "kindergarten", "hospital", "clinic", "place_of_worship"}
            or tags.get("amenity") in {"fuel", "vehicle_inspection"}
            or tags.get("shop") in {"supermarket", "mall", "department_store", "wholesale", "doityourself"}
            or rw_val in {"station", "platform"}
            or is_surface_railway
            or is_water
        )
        poi_cat, poi_name = classify_poi_category(tags)

        geom = []
        node_ids = []
        inside = False
        prev_pt = None
        lat_sum = 0.0
        lon_sum = 0.0
        all_locations_valid = True

        for nd in w.nodes:
            if nd.location.valid():
                lat, lon = nd.location.lat, nd.location.lon
                lat_sum += lat
                lon_sum += lon
                geom.append({"lat": round(lat, 6), "lon": round(lon, 6)})
                node_ids.append(nd.ref)
                if not inside:
                    if in_box(lat, lon):
                        inside = True
                    elif prev_pt is not None and seg_intersects_box(prev_pt[0], prev_pt[1], lat, lon):
                        inside = True
                prev_pt = (lat, lon)
            else:
                all_locations_valid = False

        if inside and len(geom) >= 2 and all_locations_valid:
            self.way_geometry_by_id[w.id] = (node_ids, geom)

        if keep_element and inside and len(geom) >= 2:
            if is_surface_railway and not is_building and "highway" not in tags:
                rw_tag_keys = ("railway", "bridge", "layer", "service", "usage", "name")
                out_tags = {k: tags[k] for k in rw_tag_keys if k in tags}
            elif is_water and not is_building and "highway" not in tags:
                water_tag_keys = ("natural", "water", "waterway", "landuse", "name", "tunnel", "layer")
                out_tags = {k: tags[k] for k in water_tag_keys if k in tags}
            else:
                out_tags = tags
            item = {
                "type": "way",
                "id": w.id,
                "nodes": node_ids,
                "geometry": geom,
                "tags": out_tags,
            }
            if "highway" in tags or "cycleway" in tags or tags.get("bicycle") == "designated":
                item["laneData"] = get_lane_data(tags)
            self.elements.append(item)

        if poi_cat and len(geom) >= 2:
            avg_lat = lat_sum / len(geom)
            avg_lon = lon_sum / len(geom)
            if in_box(avg_lat, avg_lon):
                entry = {
                    "lat": round(avg_lat, 6),
                    "lon": round(avg_lon, 6),
                    "name": poi_name,
                    "category": poi_cat,
                }
                if poi_cat == "worship" and tags.get("religion"):
                    entry["religion"] = str(tags.get("religion")).strip().lower()
                self.pois.append(entry)

    def relation(self, r):
        tags = {t.k: t.v for t in r.tags}
        is_building_rel = "building" in tags or "building:part" in tags
        is_water_rel = (
            tags.get("natural") == "water"
            or "water" in tags
            or tags.get("landuse") in {"reservoir", "basin"}
        )
        if tags.get("type") != "multipolygon" or not (is_building_rel or is_water_rel):
            return
        if is_building_rel and is_underground_building(tags):
            return
        if not any(
            member.type == "w" and member.ref in self.way_geometry_by_id
            for member in r.members
        ):
            return

        def relation_rings(role):
            pending = []
            rings = []
            for member in r.members:
                if member.type != "w" or member.role != role:
                    continue
                member_geometry = self.way_geometry_by_id.get(member.ref)
                if member_geometry:
                    refs, points = member_geometry
                    pending.append((list(refs), list(points)))

            while pending:
                refs, points = pending.pop()
                while refs[0] != refs[-1]:
                    match_index = next(
                        (
                            i for i, (other_refs, _) in enumerate(pending)
                            if other_refs[0] == refs[-1] or other_refs[-1] == refs[-1]
                        ),
                        None,
                    )
                    if match_index is None:
                        refs = []
                        break
                    other_refs, other_points = pending.pop(match_index)
                    if other_refs[0] == refs[-1]:
                        refs.extend(other_refs[1:])
                        points.extend(other_points[1:])
                    else:
                        refs.extend(reversed(other_refs[:-1]))
                        points.extend(reversed(other_points[:-1]))
                if len(refs) >= 4 and refs[0] == refs[-1]:
                    rings.append((refs, points))
            return rings

        outer_rings = relation_rings("outer")
        inner_rings = relation_rings("inner")
        if not outer_rings:
            print(f"[OSM_BUILDING_RELATION_NO_OUTER] {r.id}")
            return

        def point_in_ring(point, ring):
            x, y = point["lon"], point["lat"]
            inside = False
            previous = ring[-1]
            for current in ring:
                if (current["lat"] > y) != (previous["lat"] > y):
                    cross_lon = (
                        (previous["lon"] - current["lon"]) * (y - current["lat"])
                        / (previous["lat"] - current["lat"])
                        + current["lon"]
                    )
                    if x < cross_lon:
                        inside = not inside
                previous = current
            return inside

        def ring_intersects_box(geom):
            if any(in_box(pt["lat"], pt["lon"]) for pt in geom):
                return True
            return any(
                seg_intersects_box(
                    geom[i]["lat"], geom[i]["lon"],
                    geom[(i + 1) % len(geom)]["lat"], geom[(i + 1) % len(geom)]["lon"],
                )
                for i in range(len(geom))
            )

        for ring_index, (outer_refs, outer_geom) in enumerate(outer_rings):
            if not ring_intersects_box(outer_geom):
                continue
            holes = [
                hole_geom
                for _, hole_geom in inner_rings
                if point_in_ring(hole_geom[0], outer_geom)
            ]

            rel_tags = (
                {k: tags[k] for k in ("natural", "water", "waterway", "landuse", "name") if k in tags}
                if (is_water_rel and not is_building_rel)
                else tags
            )
            self.elements.append({
                "type": "way",
                "id": -(abs(r.id) * 1000 + ring_index + 1),
                "nodes": outer_refs,
                "geometry": outer_geom,
                "holes": holes,
                "tags": rel_tags,
            })


def _pick_zip_json_members(zf):
    json_members = [
        name for name in zf.namelist()
        if not name.startswith("__MACOSX")
        and not os.path.basename(name).startswith(".")
        and name.lower().endswith((".json", ".geojson"))
    ]
    wgs84_members = [name for name in json_members if "4326" in name]
    return wgs84_members if wgs84_members else json_members


def _extract_feature_points(geom):
    if not isinstance(geom, dict):
        return []
    gtype = geom.get("type")
    coords = geom.get("coordinates")
    if not coords:
        return []
    if gtype == "Point" and len(coords) >= 2:
        return [coords]
    if gtype == "MultiPoint":
        return [pt for pt in coords if isinstance(pt, (list, tuple)) and len(pt) >= 2]
    return []


def filter_local_signs():
    zip_files = sorted(glob.glob("verkehrszeichen*.zip"))
    if not zip_files:
        print("Uyarı: Klasörde verkehrszeichen*.zip dosyası bulunamadı.")
        return

    zip_path = zip_files[-1]
    print(f"Trafik levhaları lokal arşivden filtreleniyor: {zip_path} ...")
    matched_features = []
    total_in_box = 0

    with zipfile.ZipFile(zip_path, "r") as zf:
        json_members = _pick_zip_json_members(zf)

        seen_signs = set()

        for member in json_members:
            with zf.open(member) as jf:
                data = json.loads(jf.read().decode("utf-8-sig"))

            features = data.get("features", []) if isinstance(data, dict) else []
            for feat in features:
                props = feat.get("properties") or {}
                nr = str(props.get("vz_nr") or "").strip()
                # Kullanılmayan levha kodlarını en baştan ele
                if not nr or nr.startswith("274.2") or (nr != "350" and not nr.startswith(RELEVANT_SIGN_PREFIXES)):
                    continue

                geom = feat.get("geometry") or {}
                gtype = geom.get("type")
                coords = geom.get("coordinates")
                if not coords:
                    continue

                pt = None
                if gtype == "Point" and len(coords) >= 2:
                    pt = coords
                elif gtype == "MultiPoint" and len(coords) > 0 and len(coords[0]) >= 2:
                    pt = coords[0]
                if not pt:
                    continue

                lon, lat = normalize_lon_lat(float(pt[0]), float(pt[1]))
                if in_box(lat, lon):
                    dedup_key = (
                        props.get("aufstell_id"),
                        nr,
                        props.get("azimut"),
                        round(lon, 6),
                        round(lat, 6),
                    )
                    if dedup_key in seen_signs:
                        continue
                    seen_signs.add(dedup_key)
                    total_in_box += 1
                    slim_props = {k: props[k] for k in KEEP_SIGN_PROPS if k in props and props[k] is not None}
                    if nr in MANDATORY_SIGN_MAP:
                        slim_props["sign_type"] = MANDATORY_SIGN_MAP[nr]
                    else:
                        for code, stype in sorted(MANDATORY_SIGN_MAP.items(), key=lambda kv: -len(kv[0])):
                            if nr.startswith(code):
                                slim_props["sign_type"] = stype
                                break
                    matched_features.append({
                        "type": "Feature",
                        "geometry": {
                            "type": "Point",
                            "coordinates": [round(lon, 6), round(lat, 6)],
                        },
                        "properties": slim_props,
                    })

    with open("hamburg_signs.json", "w", encoding="utf-8") as sf:
        json.dump(
            {"type": "FeatureCollection", "features": matched_features},
            sf,
            ensure_ascii=False,
            separators=(",", ":"),
        )
    print(f"hamburg_signs.json güncellendi: {total_in_box} aktif StVO tabelası (gereksizler elendi).")
    return matched_features


def filter_local_lights(lat=CENTER_LAT, lon=CENTER_LON, radius_km=RADIUS_KM):
    zip_files = sorted(glob.glob("lichtsignalanlagen*.zip"))
    if not zip_files:
        print("Uyarı: Klasörde lichtsignalanlagen*.zip dosyası bulunamadı.")
        return

    zip_path = zip_files[-1]
    d_lat_box = radius_km / 111.32
    d_lon_box = radius_km / (111.32 * math.cos(math.radians(lat)))
    min_lat, max_lat = lat - d_lat_box, lat + d_lat_box
    min_lon, max_lon = lon - d_lon_box, lon + d_lon_box

    matched_features = []
    seen_lights = set()

    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in _pick_zip_json_members(zf):
            with zf.open(member) as jf:
                data = json.loads(jf.read().decode("utf-8-sig"))
            features = data.get("features", []) if isinstance(data, dict) else []
            for feat in features:
                props = feat.get("properties") or {}
                for pt in _extract_feature_points(feat.get("geometry")):
                    flon, flat = normalize_lon_lat(float(pt[0]), float(pt[1]))
                    if not (min_lat <= flat <= max_lat and min_lon <= flon <= max_lon):
                        continue
                    dedup_key = (props.get("knoten"), round(flon, 6), round(flat, 6))
                    if dedup_key in seen_lights:
                        continue
                    seen_lights.add(dedup_key)

                    slim_props = {}
                    if props.get("knoten") is not None:
                        slim_props["knoten"] = props.get("knoten")
                    art = str(props.get("art") or "").strip()
                    if art:
                        slim_props["art"] = art
                    lsa_name = str(props.get("LSA_Name") or "").strip()
                    if lsa_name:
                        slim_props["LSA_Name"] = lsa_name

                    matched_features.append({
                        "type": "Feature",
                        "geometry": {
                            "type": "Point",
                            "coordinates": [round(flon, 6), round(flat, 6)],
                        },
                        "properties": slim_props,
                    })

    with open("hamburg_lights.json", "w", encoding="utf-8") as lf:
        json.dump(
            {"type": "FeatureCollection", "features": matched_features},
            lf,
            ensure_ascii=False,
            separators=(",", ":"),
        )
    print(f"hamburg_lights.json güncellendi: {len(matched_features)} trafik ışığı.")


def filter_local_trees(lat=CENTER_LAT, lon=CENTER_LON, radius_km=RADIUS_KM):
    zip_files = sorted(glob.glob("strassenbaumkataster*.zip"))
    if not zip_files:
        print("Uyarı: Klasörde strassenbaumkataster*.zip dosyası bulunamadı.")
        return

    zip_path = zip_files[-1]
    d_lat_box = radius_km / 111.32
    d_lon_box = radius_km / (111.32 * math.cos(math.radians(lat)))
    min_lat, max_lat = lat - d_lat_box, lat + d_lat_box
    min_lon, max_lon = lon - d_lon_box, lon + d_lon_box
    cos_lat = math.cos(math.radians(lat))

    candidates = []
    seen_trees = set()

    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in _pick_zip_json_members(zf):
            with zf.open(member) as jf:
                data = json.loads(jf.read().decode("utf-8-sig"))
            features = data.get("features", []) if isinstance(data, dict) else []
            for feat in features:
                props = feat.get("properties") or {}
                for pt in _extract_feature_points(feat.get("geometry")):
                    flon, flat = normalize_lon_lat(float(pt[0]), float(pt[1]))
                    if not (min_lat <= flat <= max_lat and min_lon <= flon <= max_lon):
                        continue
                    dedup_key = (props.get("baumid"), round(flon, 6), round(flat, 6))
                    if dedup_key in seen_trees:
                        continue
                    seen_trees.add(dedup_key)

                    dm = math.hypot((flat - lat) * 111320.0, (flon - lon) * 111320.0 * cos_lat)
                    slim_props = {}
                    if props.get("kronendurchmesser") is not None:
                        slim_props["kronendurchmesser"] = props.get("kronendurchmesser")
                    if props.get("stammumfang") is not None:
                        slim_props["stammumfang"] = props.get("stammumfang")

                    candidates.append((dm, {
                        "type": "Feature",
                        "geometry": {
                            "type": "Point",
                            "coordinates": [round(flon, 6), round(flat, 6)],
                        },
                        "properties": slim_props,
                    }))

    candidates.sort(key=lambda item: item[0])
    matched_features = [item[1] for item in candidates[:3000]]

    with open("hamburg_trees.json", "w", encoding="utf-8") as tf:
        json.dump(
            {"type": "FeatureCollection", "features": matched_features},
            tf,
            ensure_ascii=False,
            separators=(",", ":"),
        )
    print(f"hamburg_trees.json güncellendi: {len(matched_features)} sokak ağacı (toplam aday: {len(candidates)}).")


# 1) OSM haritasını filtrele
pbf_file = args.pbf
if not os.path.exists(pbf_file):
    pbf_files = sorted(glob.glob("*.osm.pbf"))
    if not pbf_files:
        raise FileNotFoundError("Klasörde .osm.pbf dosyası bulunamadı!")
    pbf_file = pbf_files[-1]
    print(f"Otomatik bulunan PBF dosyası: {pbf_file}")

print(f"OSM filtreleniyor: ({CENTER_LAT:.5f}, {CENTER_LON:.5f}) r={RADIUS_KM} km ...")
handler = HamburgFilter()
handler.apply_file(pbf_file, locations=True)

# 1) Trafik levhalarını lokal zip arşivinden filtrele
signs_features = filter_local_signs() or []

out_path = args.out or "hamburg_osm.json"
out_dir = os.path.dirname(out_path)
if out_dir:
    os.makedirs(out_dir, exist_ok=True)
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(
        {
            "center": {"lat": CENTER_LAT, "lon": CENTER_LON, "radiusKm": RADIUS_KM},
            "elements": handler.elements,
            "signs": signs_features,
        },
        f,
        ensure_ascii=False,
        separators=(",", ":"),
    )

print(f"{out_path} yazıldı: {len(handler.elements)} öğe, {len(signs_features)} tabela.")

if not args.skip_root_aux:
    pois_dedup = deduplicate_pois(handler.pois, center_lat=CENTER_LAT, min_dist_m=35.0)
    with open("hamburg_pois.json", "w", encoding="utf-8") as pf:
        json.dump(
            {
                "center": {"lat": CENTER_LAT, "lon": CENTER_LON, "radiusKm": RADIUS_KM},
                "pois": pois_dedup,
            },
            pf,
            ensure_ascii=False,
            separators=(",", ":"),
        )
    print(f"hamburg_pois.json güncellendi: {len(pois_dedup)} POI.")

    # 2) Trafik ışıkları ve ağaçları lokal zip arşivinden filtrele
    filter_local_lights(CENTER_LAT, CENTER_LON, RADIUS_KM)
    filter_local_trees(CENTER_LAT, CENTER_LON, RADIUS_KM)