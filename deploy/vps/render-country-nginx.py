#!/usr/bin/env python3
"""Render trusted CA/US country headers from the DB-IP Country Lite CSV."""
import argparse
import csv
import gzip
from ipaddress import collapse_addresses, ip_address, summarize_address_range
from pathlib import Path
import re

BEGIN = "    # BEGIN PMRFP country map"
END = "    # END PMRFP country map"
GEO_HEADERS = {
    "X-Vercel-IP-Country": '""',
    "X-Vercel-IP-Country-Region": '""',
    "CF-IPCountry": "$pmrfp_country",
}


def render(source, nginx):
    groups = {(country, version): [] for country in ("CA", "US") for version in (4, 6)}
    for first, last, country in csv.reader(source):
        if country in ("CA", "US"):
            start = ip_address(first)
            groups[country, start.version].extend(summarize_address_range(start, ip_address(last)))
    if any(not addresses for addresses in groups.values()):
        raise ValueError("DB-IP dataset is missing an expected country or address family")

    rules = [BEGIN, "    # IP Geolocation by DB-IP, https://db-ip.com (CC BY 4.0)",
             '    geo $pmrfp_country {', '        default "";']
    for (country, _), addresses in groups.items():
        rules.extend(f"        {net} {country};" for net in collapse_addresses(addresses))
    rules.extend(["    }", END])

    if nginx.count(BEGIN) != nginx.count(END) or nginx.count(BEGIN) > 1:
        raise ValueError("Unexpected existing country map markers")
    nginx = re.sub(rf"{re.escape(BEGIN)}\n.*?{re.escape(END)}\n", "", nginx, flags=re.S)
    nginx, count = re.subn(r"^http \{\n", "http {\n" + "\n".join(rules) + "\n", nginx, flags=re.M)
    if count != 1:
        raise ValueError("Expected one Nginx http block")

    for name, value in GEO_HEADERS.items():
        nginx = re.sub(rf"^\s*proxy_set_header {re.escape(name)} [^;]+;\n", "", nginx, flags=re.M | re.I)
    anchor = "    proxy_set_header X-Real-IP $remote_addr;\n"
    if nginx.count(anchor) != 1:
        raise ValueError("Expected the canonical VPS proxy headers")
    return nginx.replace(anchor, anchor + "".join(
        f"    proxy_set_header {name} {value};\n" for name, value in GEO_HEADERS.items()
    ), 1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("country_csv_gz", type=Path)
    parser.add_argument("nginx_config", type=Path)
    args = parser.parse_args()
    with gzip.open(args.country_csv_gz, "rt", encoding="utf-8", newline="") as source:
        print(render(source, args.nginx_config.read_text(encoding="utf-8")), end="")
