import type { AirportInfo } from "@/types/flight";

interface RawAirportTuple {
  iata: string;
  icao: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
}

/**
 * Curated global index of major commercial airports used for zero-cost GPS search-space
 * narrowing before querying AviationStack /v1/flights (which lacks native lat/lon bbox filters).
 */
const MAJOR_AIRPORTS: readonly RawAirportTuple[] = [
  // United States - Major & Regional Hubs
  { iata: "ATL", icao: "KATL", name: "Hartsfield-Jackson Atlanta Intl", city: "Atlanta", country: "US", lat: 33.6407, lon: -84.4277 },
  { iata: "LAX", icao: "KLAX", name: "Los Angeles Intl", city: "Los Angeles", country: "US", lat: 33.9416, lon: -118.4085 },
  { iata: "ORD", icao: "KORD", name: "Chicago O'Hare Intl", city: "Chicago", country: "US", lat: 41.9742, lon: -87.9073 },
  { iata: "MDW", icao: "KMDW", name: "Chicago Midway Intl", city: "Chicago", country: "US", lat: 41.7868, lon: -87.7522 },
  { iata: "DFW", icao: "KDFW", name: "Dallas/Fort Worth Intl", city: "Dallas", country: "US", lat: 32.8998, lon: -97.0403 },
  { iata: "DAL", icao: "KDAL", name: "Dallas Love Field", city: "Dallas", country: "US", lat: 32.8471, lon: -96.8518 },
  { iata: "DEN", icao: "KDEN", name: "Denver Intl", city: "Denver", country: "US", lat: 39.8561, lon: -104.6737 },
  { iata: "JFK", icao: "KJFK", name: "John F. Kennedy Intl", city: "New York", country: "US", lat: 40.6413, lon: -73.7781 },
  { iata: "EWR", icao: "KEWR", name: "Newark Liberty Intl", city: "Newark", country: "US", lat: 40.6895, lon: -74.1745 },
  { iata: "LGA", icao: "KLGA", name: "LaGuardia", city: "New York", country: "US", lat: 40.7769, lon: -73.8740 },
  { iata: "SFO", icao: "KSFO", name: "San Francisco Intl", city: "San Francisco", country: "US", lat: 37.6213, lon: -122.3790 },
  { iata: "OAK", icao: "KOAK", name: "Oakland Intl", city: "Oakland", country: "US", lat: 37.7126, lon: -122.2197 },
  { iata: "SJC", icao: "KSJC", name: "San Jose Mineta Intl", city: "San Jose", country: "US", lat: 37.3639, lon: -121.9289 },
  { iata: "SEA", icao: "KSEA", name: "Seattle-Tacoma Intl", city: "Seattle", country: "US", lat: 47.4502, lon: -122.3088 },
  { iata: "LAS", icao: "KLAS", name: "Harry Reid Intl", city: "Las Vegas", country: "US", lat: 36.0840, lon: -115.1537 },
  { iata: "MCO", icao: "KMCO", name: "Orlando Intl", city: "Orlando", country: "US", lat: 28.4312, lon: -81.3081 },
  { iata: "MIA", icao: "KMIA", name: "Miami Intl", city: "Miami", country: "US", lat: 25.7959, lon: -80.2870 },
  { iata: "FLL", icao: "KFLL", name: "Fort Lauderdale-Hollywood Intl", city: "Fort Lauderdale", country: "US", lat: 26.0742, lon: -80.1506 },
  { iata: "CLT", icao: "KCLT", name: "Charlotte Douglas Intl", city: "Charlotte", country: "US", lat: 35.2144, lon: -80.9473 },
  { iata: "PHX", icao: "KPHX", name: "Phoenix Sky Harbor Intl", city: "Phoenix", country: "US", lat: 33.4373, lon: -112.0078 },
  { iata: "IAH", icao: "KIAH", name: "George Bush Intercontinental", city: "Houston", country: "US", lat: 29.9902, lon: -95.3368 },
  { iata: "HOU", icao: "KHOU", name: "William P. Hobby", city: "Houston", country: "US", lat: 29.6454, lon: -95.2789 },
  { iata: "BOS", icao: "KBOS", name: "Boston Logan Intl", city: "Boston", country: "US", lat: 42.3656, lon: -71.0096 },
  { iata: "MSP", icao: "KMSP", name: "Minneapolis-Saint Paul Intl", city: "Minneapolis", country: "US", lat: 44.8848, lon: -93.2223 },
  { iata: "DTW", icao: "KDTW", name: "Detroit Metropolitan Wayne County", city: "Detroit", country: "US", lat: 42.2162, lon: -83.3554 },
  { iata: "PHL", icao: "KPHL", name: "Philadelphia Intl", city: "Philadelphia", country: "US", lat: 39.8744, lon: -75.2424 },
  { iata: "IAD", icao: "KIAD", name: "Washington Dulles Intl", city: "Washington", country: "US", lat: 38.9531, lon: -77.4565 },
  { iata: "DCA", icao: "KDCA", name: "Ronald Reagan Washington National", city: "Washington", country: "US", lat: 38.8512, lon: -77.0402 },
  { iata: "BWI", icao: "KBWI", name: "Baltimore/Washington Intl", city: "Baltimore", country: "US", lat: 39.1774, lon: -76.6684 },
  { iata: "SLC", icao: "KSLC", name: "Salt Lake City Intl", city: "Salt Lake City", country: "US", lat: 40.7899, lon: -111.9791 },
  { iata: "SAN", icao: "KSAN", name: "San Diego Intl", city: "San Diego", country: "US", lat: 32.7338, lon: -117.1933 },
  { iata: "TPA", icao: "KTPA", name: "Tampa Intl", city: "Tampa", country: "US", lat: 27.9755, lon: -82.5332 },
  { iata: "PDX", icao: "KPDX", name: "Portland Intl", city: "Portland", country: "US", lat: 45.5898, lon: -122.5951 },
  { iata: "BNA", icao: "KBNA", name: "Nashville Intl", city: "Nashville", country: "US", lat: 36.1263, lon: -86.6774 },
  { iata: "AUS", icao: "KAUS", name: "Austin-Bergstrom Intl", city: "Austin", country: "US", lat: 30.1975, lon: -97.6664 },
  { iata: "SAT", icao: "KSAT", name: "San Antonio Intl", city: "San Antonio", country: "US", lat: 29.5337, lon: -98.4698 },
  { iata: "RDU", icao: "KRDU", name: "Raleigh-Durham Intl", city: "Raleigh", country: "US", lat: 35.8801, lon: -78.7880 },
  { iata: "STL", icao: "KSTL", name: "St. Louis Lambert Intl", city: "St. Louis", country: "US", lat: 38.7487, lon: -90.3700 },
  { iata: "MCI", icao: "KMCI", name: "Kansas City Intl", city: "Kansas City", country: "US", lat: 39.2976, lon: -94.7139 },
  { iata: "IND", icao: "KIND", name: "Indianapolis Intl", city: "Indianapolis", country: "US", lat: 39.7173, lon: -86.2944 },
  { iata: "CMH", icao: "KCMH", name: "John Glenn Columbus Intl", city: "Columbus", country: "US", lat: 39.9980, lon: -82.8919 },
  { iata: "CVG", icao: "KCVG", name: "Cincinnati/Northern Kentucky Intl", city: "Cincinnati", country: "US", lat: 39.0488, lon: -84.6678 },
  { iata: "CLE", icao: "KCLE", name: "Cleveland Hopkins Intl", city: "Cleveland", country: "US", lat: 41.4117, lon: -81.8498 },
  { iata: "PIT", icao: "KPIT", name: "Pittsburgh Intl", city: "Pittsburgh", country: "US", lat: 40.4915, lon: -80.2329 },
  { iata: "MKE", icao: "KMKE", name: "Milwaukee Mitchell Intl", city: "Milwaukee", country: "US", lat: 42.9472, lon: -87.8966 },
  { iata: "MSY", icao: "KMSY", name: "Louis Armstrong New Orleans Intl", city: "New Orleans", country: "US", lat: 29.9934, lon: -90.2580 },
  { iata: "SMF", icao: "KSMF", name: "Sacramento Intl", city: "Sacramento", country: "US", lat: 38.6954, lon: -121.5908 },
  { iata: "SNA", icao: "KSNA", name: "John Wayne Airport", city: "Santa Ana", country: "US", lat: 33.6757, lon: -117.8682 },
  { iata: "ONT", icao: "KONT", name: "Ontario Intl", city: "Ontario", country: "US", lat: 34.0560, lon: -117.6012 },
  { iata: "BUR", icao: "KBUR", name: "Hollywood Burbank", city: "Burbank", country: "US", lat: 34.2007, lon: -118.3587 },
  { iata: "RSW", icao: "KRSW", name: "Southwest Florida Intl", city: "Fort Myers", country: "US", lat: 26.5362, lon: -81.7552 },
  { iata: "PBI", icao: "KPBI", name: "Palm Beach Intl", city: "West Palm Beach", country: "US", lat: 26.6832, lon: -80.0956 },
  { iata: "JAX", icao: "KJAX", name: "Jacksonville Intl", city: "Jacksonville", country: "US", lat: 30.4941, lon: -81.6879 },
  { iata: "BDL", icao: "KBDL", name: "Bradley Intl", city: "Hartford", country: "US", lat: 41.9389, lon: -72.6832 },
  { iata: "BUF", icao: "KBUF", name: "Buffalo Niagara Intl", city: "Buffalo", country: "US", lat: 42.9405, lon: -78.7322 },
  { iata: "OMA", icao: "KOMA", name: "Eppley Airfield", city: "Omaha", country: "US", lat: 41.3032, lon: -95.8941 },
  { iata: "OKC", icao: "KOKC", name: "Will Rogers World", city: "Oklahoma City", country: "US", lat: 35.3931, lon: -97.6007 },
  { iata: "ABQ", icao: "KABQ", name: "Albuquerque Intl Sunport", city: "Albuquerque", country: "US", lat: 35.0402, lon: -106.6090 },
  { iata: "ELP", icao: "KELP", name: "El Paso Intl", city: "El Paso", country: "US", lat: 31.8072, lon: -106.3776 },
  { iata: "TUS", icao: "KTUS", name: "Tucson Intl", city: "Tucson", country: "US", lat: 32.1161, lon: -110.9410 },
  { iata: "BOI", icao: "KBOI", name: "Boise Airport", city: "Boise", country: "US", lat: 43.5644, lon: -116.2228 },
  { iata: "RNO", icao: "KRNO", name: "Reno-Tahoe Intl", city: "Reno", country: "US", lat: 39.4991, lon: -119.7681 },
  { iata: "MEM", icao: "KMEM", name: "Memphis Intl", city: "Memphis", country: "US", lat: 35.0424, lon: -89.9767 },
  { iata: "SDF", icao: "KSDF", name: "Louisville Muhammad Ali Intl", city: "Louisville", country: "US", lat: 38.1744, lon: -85.7360 },
  { iata: "RIC", icao: "KRIC", name: "Richmond Intl", city: "Richmond", country: "US", lat: 37.5052, lon: -77.3197 },
  { iata: "ORF", icao: "KORF", name: "Norfolk Intl", city: "Norfolk", country: "US", lat: 36.8946, lon: -76.2012 },
  { iata: "CHS", icao: "KCHS", name: "Charleston Intl", city: "Charleston", country: "US", lat: 32.8986, lon: -80.0405 },
  { iata: "HNL", icao: "PHNL", name: "Daniel K. Inouye Intl", city: "Honolulu", country: "US", lat: 21.3245, lon: -157.9251 },
  { iata: "OGG", icao: "PHOG", name: "Kahului Airport", city: "Kahului", country: "US", lat: 20.8986, lon: -156.4305 },
  { iata: "ANC", icao: "PANC", name: "Ted Stevens Anchorage Intl", city: "Anchorage", country: "US", lat: 61.1743, lon: -149.9982 },
  { iata: "SJU", icao: "TJSJ", name: "Luis Munoz Marin Intl", city: "San Juan", country: "PR", lat: 18.4394, lon: -66.0018 },

  // Canada & Mexico
  { iata: "YYZ", icao: "CYYZ", name: "Toronto Pearson Intl", city: "Toronto", country: "CA", lat: 43.6777, lon: -79.6248 },
  { iata: "YVR", icao: "CYVR", name: "Vancouver Intl", city: "Vancouver", country: "CA", lat: 49.1967, lon: -123.1815 },
  { iata: "YUL", icao: "CYUL", name: "Montreal-Trudeau Intl", city: "Montreal", country: "CA", lat: 45.4706, lon: -73.7408 },
  { iata: "YYC", icao: "CYYC", name: "Calgary Intl", city: "Calgary", country: "CA", lat: 51.1215, lon: -114.0076 },
  { iata: "YEG", icao: "CYEG", name: "Edmonton Intl", city: "Edmonton", country: "CA", lat: 53.3097, lon: -113.5797 },
  { iata: "YOW", icao: "CYOW", name: "Ottawa Macdonald-Cartier Intl", city: "Ottawa", country: "CA", lat: 45.3225, lon: -75.6692 },
  { iata: "YHZ", icao: "CYHZ", name: "Halifax Stanfield Intl", city: "Halifax", country: "CA", lat: 44.8808, lon: -63.5086 },
  { iata: "YWG", icao: "CYWG", name: "Winnipeg James Armstrong Richardson Intl", city: "Winnipeg", country: "CA", lat: 49.9100, lon: -97.2399 },
  { iata: "MEX", icao: "MMMX", name: "Mexico City Intl", city: "Mexico City", country: "MX", lat: 19.4363, lon: -99.0721 },
  { iata: "CUN", icao: "MMUN", name: "Cancun Intl", city: "Cancun", country: "MX", lat: 21.0365, lon: -86.8771 },
  { iata: "GDL", icao: "MMGL", name: "Guadalajara Intl", city: "Guadalajara", country: "MX", lat: 20.5218, lon: -103.3112 },
  { iata: "MTY", icao: "MMMY", name: "Monterrey Intl", city: "Monterrey", country: "MX", lat: 25.7785, lon: -100.1069 },
  { iata: "TIJ", icao: "MMTJ", name: "Tijuana Intl", city: "Tijuana", country: "MX", lat: 32.5411, lon: -116.9700 },
  { iata: "SJD", icao: "MMSD", name: "Los Cabos Intl", city: "San Jose del Cabo", country: "MX", lat: 23.1518, lon: -109.7210 },

  // Europe
  { iata: "LHR", icao: "EGLL", name: "London Heathrow", city: "London", country: "GB", lat: 51.4700, lon: -0.4543 },
  { iata: "LGW", icao: "EGKK", name: "London Gatwick", city: "London", country: "GB", lat: 51.1537, lon: -0.1821 },
  { iata: "STN", icao: "EGSS", name: "London Stansted", city: "London", country: "GB", lat: 51.8860, lon: 0.2389 },
  { iata: "LTN", icao: "EGGW", name: "London Luton", city: "London", country: "GB", lat: 51.8747, lon: -0.3683 },
  { iata: "MAN", icao: "EGCC", name: "Manchester Airport", city: "Manchester", country: "GB", lat: 53.3537, lon: -2.2750 },
  { iata: "EDI", icao: "EGPH", name: "Edinburgh Airport", city: "Edinburgh", country: "GB", lat: 55.9500, lon: -3.3725 },
  { iata: "BHX", icao: "EGBB", name: "Birmingham Airport", city: "Birmingham", country: "GB", lat: 52.4539, lon: -1.7480 },
  { iata: "DUB", icao: "EIDW", name: "Dublin Airport", city: "Dublin", country: "IE", lat: 53.4264, lon: -6.2499 },
  { iata: "CDG", icao: "LFPG", name: "Paris Charles de Gaulle", city: "Paris", country: "FR", lat: 49.0097, lon: 2.5479 },
  { iata: "ORY", icao: "LFPO", name: "Paris Orly", city: "Paris", country: "FR", lat: 48.7262, lon: 2.3652 },
  { iata: "NCE", icao: "LFMN", name: "Nice Cote d'Azur", city: "Nice", country: "FR", lat: 43.6584, lon: 7.2159 },
  { iata: "LYS", icao: "LFLL", name: "Lyon-Saint Exupery", city: "Lyon", country: "FR", lat: 45.7256, lon: 5.0811 },
  { iata: "AMS", icao: "EHAM", name: "Amsterdam Schiphol", city: "Amsterdam", country: "NL", lat: 52.3105, lon: 4.7683 },
  { iata: "FRA", icao: "EDDF", name: "Frankfurt Airport", city: "Frankfurt", country: "DE", lat: 50.0379, lon: 8.5622 },
  { iata: "MUC", icao: "EDDM", name: "Munich Airport", city: "Munich", country: "DE", lat: 48.3537, lon: 11.7750 },
  { iata: "BER", icao: "EDDB", name: "Berlin Brandenburg", city: "Berlin", country: "DE", lat: 52.3667, lon: 13.5033 },
  { iata: "DUS", icao: "EDDL", name: "Dusseldorf Airport", city: "Dusseldorf", country: "DE", lat: 51.2895, lon: 6.7668 },
  { iata: "HAM", icao: "EDDH", name: "Hamburg Airport", city: "Hamburg", country: "DE", lat: 53.6304, lon: 9.9882 },
  { iata: "ZRH", icao: "LSZH", name: "Zurich Airport", city: "Zurich", country: "CH", lat: 47.4647, lon: 8.5492 },
  { iata: "GVA", icao: "LSGG", name: "Geneva Airport", city: "Geneva", country: "CH", lat: 46.2381, lon: 6.1089 },
  { iata: "VIE", icao: "LOWW", name: "Vienna Intl", city: "Vienna", country: "AT", lat: 48.1103, lon: 16.5697 },
  { iata: "MAD", icao: "LEMD", name: "Adolfo Suarez Madrid-Barajas", city: "Madrid", country: "ES", lat: 40.4983, lon: -3.5676 },
  { iata: "BCN", icao: "LEBL", name: "Josep Tarradellas Barcelona-El Prat", city: "Barcelona", country: "ES", lat: 41.2974, lon: 2.0833 },
  { iata: "PMI", icao: "LEPA", name: "Palma de Mallorca", city: "Palma", country: "ES", lat: 39.5517, lon: 2.7388 },
  { iata: "AGP", icao: "LEMG", name: "Malaga-Costa del Sol", city: "Malaga", country: "ES", lat: 36.6749, lon: -4.4991 },
  { iata: "LIS", icao: "LPPT", name: "Humberto Delgado Airport", city: "Lisbon", country: "PT", lat: 38.7742, lon: -9.1342 },
  { iata: "OPO", icao: "LPPR", name: "Francisco Sa Carneiro", city: "Porto", country: "PT", lat: 41.2481, lon: -8.6814 },
  { iata: "FCO", icao: "LIRF", name: "Leonardo da Vinci-Fiumicino", city: "Rome", country: "IT", lat: 41.8003, lon: 12.2389 },
  { iata: "MXP", icao: "LIMC", name: "Milan Malpensa", city: "Milan", country: "IT", lat: 45.6306, lon: 8.7281 },
  { iata: "LIN", icao: "LIML", name: "Milan Linate", city: "Milan", country: "IT", lat: 45.4494, lon: 9.2783 },
  { iata: "VCE", icao: "LIPZ", name: "Venice Marco Polo", city: "Venice", country: "IT", lat: 45.5053, lon: 12.3519 },
  { iata: "BRU", icao: "EBBR", name: "Brussels Airport", city: "Brussels", country: "BE", lat: 50.9010, lon: 4.4856 },
  { iata: "CPH", icao: "EKCH", name: "Copenhagen Airport", city: "Copenhagen", country: "DK", lat: 55.6180, lon: 12.6508 },
  { iata: "OSL", icao: "ENGM", name: "Oslo Gardermoen", city: "Oslo", country: "NO", lat: 60.1976, lon: 11.1004 },
  { iata: "ARN", icao: "ESSA", name: "Stockholm Arlanda", city: "Stockholm", country: "SE", lat: 59.6498, lon: 17.9238 },
  { iata: "HEL", icao: "EFHK", name: "Helsinki-Vantaa", city: "Helsinki", country: "FI", lat: 60.3172, lon: 24.9633 },
  { iata: "WAW", icao: "EPWA", name: "Warsaw Chopin", city: "Warsaw", country: "PL", lat: 52.1657, lon: 20.9671 },
  { iata: "PRG", icao: "LKPR", name: "Vaclav Havel Prague", city: "Prague", country: "CZ", lat: 50.1008, lon: 14.2600 },
  { iata: "BUD", icao: "LHBP", name: "Budapest Ferenc Liszt Intl", city: "Budapest", country: "HU", lat: 47.4369, lon: 19.2556 },
  { iata: "ATH", icao: "LGAV", name: "Athens Intl", city: "Athens", country: "GR", lat: 37.9364, lon: 23.9445 },
  { iata: "IST", icao: "LTFM", name: "Istanbul Airport", city: "Istanbul", country: "TR", lat: 41.2753, lon: 28.7519 },
  { iata: "SAW", icao: "LTFJ", name: "Sabiha Gokcen Intl", city: "Istanbul", country: "TR", lat: 40.8986, lon: 29.3092 },
  { iata: "KEF", icao: "BIKF", name: "Keflavik Intl", city: "Reykjavik", country: "IS", lat: 63.9850, lon: -22.6056 },

  // Middle East & Africa
  { iata: "DXB", icao: "OMDB", name: "Dubai Intl", city: "Dubai", country: "AE", lat: 25.2532, lon: 55.3657 },
  { iata: "AUH", icao: "OMAA", name: "Zayed Intl", city: "Abu Dhabi", country: "AE", lat: 24.4330, lon: 54.6511 },
  { iata: "DOH", icao: "OTHH", name: "Hamad Intl", city: "Doha", country: "QA", lat: 25.2731, lon: 51.6081 },
  { iata: "RUH", icao: "OERK", name: "King Khalid Intl", city: "Riyadh", country: "SA", lat: 24.9576, lon: 46.6988 },
  { iata: "JED", icao: "OEJN", name: "King Abdulaziz Intl", city: "Jeddah", country: "SA", lat: 21.6796, lon: 39.1565 },
  { iata: "TLV", icao: "LLBG", name: "Ben Gurion Airport", city: "Tel Aviv", country: "IL", lat: 32.0055, lon: 34.8854 },
  { iata: "AMM", icao: "OJAI", name: "Queen Alia Intl", city: "Amman", country: "JO", lat: 31.7226, lon: 35.9932 },
  { iata: "CAI", icao: "HECA", name: "Cairo Intl", city: "Cairo", country: "EG", lat: 30.1219, lon: 31.4056 },
  { iata: "JNB", icao: "FAOR", name: "O. R. Tambo Intl", city: "Johannesburg", country: "ZA", lat: -26.1367, lon: 28.2411 },
  { iata: "CPT", icao: "FACT", name: "Cape Town Intl", city: "Cape Town", country: "ZA", lat: -33.9715, lon: 18.6021 },
  { iata: "ADD", icao: "HAAB", name: "Addis Ababa Bole Intl", city: "Addis Ababa", country: "ET", lat: 8.9779, lon: 38.7993 },
  { iata: "CMN", icao: "GMMN", name: "Mohammed V Intl", city: "Casablanca", country: "MA", lat: 33.3675, lon: -7.5899 },
  { iata: "NBO", icao: "HKJK", name: "Jomo Kenyatta Intl", city: "Nairobi", country: "KE", lat: -1.3192, lon: 36.9278 },
  { iata: "LOS", icao: "DNMM", name: "Murtala Muhammed Intl", city: "Lagos", country: "NG", lat: 6.5774, lon: 3.3212 },

  // Asia & Oceania
  { iata: "HND", icao: "RJTT", name: "Tokyo Haneda", city: "Tokyo", country: "JP", lat: 35.5494, lon: 139.7798 },
  { iata: "NRT", icao: "RJAA", name: "Narita Intl", city: "Tokyo", country: "JP", lat: 35.7720, lon: 140.3929 },
  { iata: "KIX", icao: "RJBB", name: "Kansai Intl", city: "Osaka", country: "JP", lat: 34.4347, lon: 135.2440 },
  { iata: "ITM", icao: "RJOO", name: "Osaka Itami", city: "Osaka", country: "JP", lat: 34.7855, lon: 135.4382 },
  { iata: "FUK", icao: "RJFF", name: "Fukuoka Airport", city: "Fukuoka", country: "JP", lat: 33.5859, lon: 130.4507 },
  { iata: "CTS", icao: "RJCC", name: "New Chitose", city: "Sapporo", country: "JP", lat: 42.7752, lon: 141.6923 },
  { iata: "ICN", icao: "RKSI", name: "Incheon Intl", city: "Seoul", country: "KR", lat: 37.4602, lon: 126.4407 },
  { iata: "GMP", icao: "RKSS", name: "Gimpo Intl", city: "Seoul", country: "KR", lat: 37.5583, lon: 126.7906 },
  { iata: "PUS", icao: "RKPK", name: "Gimhae Intl", city: "Busan", country: "KR", lat: 35.1796, lon: 128.9382 },
  { iata: "SIN", icao: "WSSS", name: "Singapore Changi", city: "Singapore", country: "SG", lat: 1.3644, lon: 103.9915 },
  { iata: "KUL", icao: "WMKK", name: "Kuala Lumpur Intl", city: "Kuala Lumpur", country: "MY", lat: 2.7456, lon: 101.7099 },
  { iata: "BKK", icao: "VTBS", name: "Suvarnabhumi Airport", city: "Bangkok", country: "TH", lat: 13.6900, lon: 100.7501 },
  { iata: "DMK", icao: "VTBD", name: "Don Mueang Intl", city: "Bangkok", country: "TH", lat: 13.9126, lon: 100.6067 },
  { iata: "SGN", icao: "VVTS", name: "Tan Son Nhat Intl", city: "Ho Chi Minh City", country: "VN", lat: 10.8188, lon: 106.6519 },
  { iata: "HAN", icao: "VVNB", name: "Noi Bai Intl", city: "Hanoi", country: "VN", lat: 21.2212, lon: 105.8072 },
  { iata: "MNL", icao: "RPLL", name: "Ninoy Aquino Intl", city: "Manila", country: "PH", lat: 14.5086, lon: 121.0194 },
  { iata: "CGK", icao: "WIII", name: "Soekarno-Hatta Intl", city: "Jakarta", country: "ID", lat: -6.1256, lon: 106.6559 },
  { iata: "DPS", icao: "WADD", name: "Ngurah Rai Intl", city: "Bali", country: "ID", lat: -8.7482, lon: 115.1672 },
  { iata: "HKG", icao: "VHHH", name: "Hong Kong Intl", city: "Hong Kong", country: "HK", lat: 22.3080, lon: 113.9185 },
  { iata: "TPE", icao: "RCTP", name: "Taiwan Taoyuan Intl", city: "Taipei", country: "TW", lat: 25.0797, lon: 121.2342 },
  { iata: "PVG", icao: "ZSPD", name: "Shanghai Pudong Intl", city: "Shanghai", country: "CN", lat: 31.1443, lon: 121.8083 },
  { iata: "SHA", icao: "ZSSS", name: "Shanghai Hongqiao Intl", city: "Shanghai", country: "CN", lat: 31.1979, lon: 121.3363 },
  { iata: "PEK", icao: "ZBAA", name: "Beijing Capital Intl", city: "Beijing", country: "CN", lat: 40.0799, lon: 116.6031 },
  { iata: "PKX", icao: "ZBAD", name: "Beijing Daxing Intl", city: "Beijing", country: "CN", lat: 39.5098, lon: 116.4105 },
  { iata: "CAN", icao: "ZGGG", name: "Guangzhou Baiyun Intl", city: "Guangzhou", country: "CN", lat: 23.3924, lon: 113.2988 },
  { iata: "SZX", icao: "ZGSZ", name: "Shenzhen Bao'an Intl", city: "Shenzhen", country: "CN", lat: 22.6393, lon: 113.8107 },
  { iata: "CTU", icao: "ZUUU", name: "Chengdu Shuangliu Intl", city: "Chengdu", country: "CN", lat: 30.5785, lon: 103.9471 },
  { iata: "DEL", icao: "VIDP", name: "Indira Gandhi Intl", city: "New Delhi", country: "IN", lat: 28.5562, lon: 77.1000 },
  { iata: "BOM", icao: "VABB", name: "Chhatrapati Shivaji Maharaj Intl", city: "Mumbai", country: "IN", lat: 19.0896, lon: 72.8656 },
  { iata: "BLR", icao: "VOBL", name: "Kempegowda Intl", city: "Bengaluru", country: "IN", lat: 13.1986, lon: 77.7066 },
  { iata: "MAA", icao: "VOMM", name: "Chennai Intl", city: "Chennai", country: "IN", lat: 12.9941, lon: 80.1709 },
  { iata: "HYD", icao: "VOHS", name: "Rajiv Gandhi Intl", city: "Hyderabad", country: "IN", lat: 17.2403, lon: 78.4294 },
  { iata: "CCU", icao: "VECC", name: "Netaji Subhas Chandra Bose Intl", city: "Kolkata", country: "IN", lat: 22.6547, lon: 88.4467 },
  { iata: "SYD", icao: "YSSY", name: "Sydney Kingsford Smith", city: "Sydney", country: "AU", lat: -33.9399, lon: 151.1753 },
  { iata: "MEL", icao: "YMML", name: "Melbourne Airport", city: "Melbourne", country: "AU", lat: -37.6690, lon: 144.8410 },
  { iata: "BNE", icao: "YBBN", name: "Brisbane Airport", city: "Brisbane", country: "AU", lat: -27.3942, lon: 153.1218 },
  { iata: "PER", icao: "YPPH", name: "Perth Airport", city: "Perth", country: "AU", lat: -31.9403, lon: 115.9672 },
  { iata: "AKL", icao: "NZAA", name: "Auckland Airport", city: "Auckland", country: "NZ", lat: -37.0082, lon: 174.7850 },

  // South & Central America
  { iata: "GRU", icao: "SBGR", name: "Sao Paulo/Guarulhos Intl", city: "Sao Paulo", country: "BR", lat: -23.4356, lon: -46.4731 },
  { iata: "CGH", icao: "SBSP", name: "Sao Paulo/Congonhas", city: "Sao Paulo", country: "BR", lat: -23.6261, lon: -46.6564 },
  { iata: "GIG", icao: "SBGL", name: "Rio de Janeiro/Galeao Intl", city: "Rio de Janeiro", country: "BR", lat: -22.8099, lon: -43.2506 },
  { iata: "BSB", icao: "SBBR", name: "Brasilia Intl", city: "Brasilia", country: "BR", lat: -15.8697, lon: -47.9172 },
  { iata: "BOG", icao: "SKBO", name: "El Dorado Intl", city: "Bogota", country: "CO", lat: 4.7016, lon: -74.1469 },
  { iata: "LIM", icao: "SPJC", name: "Jorge Chavez Intl", city: "Lima", country: "PE", lat: -12.0219, lon: -77.1143 },
  { iata: "SCL", icao: "SCEL", name: "Arturo Merino Benitez Intl", city: "Santiago", country: "CL", lat: -33.3930, lon: -70.7858 },
  { iata: "EZE", icao: "SAEZ", name: "Ministro Pistarini Intl", city: "Buenos Aires", country: "AR", lat: -34.8222, lon: -58.5358 },
  { iata: "AEP", icao: "SABE", name: "Aeroparque Jorge Newbery", city: "Buenos Aires", country: "AR", lat: -34.5592, lon: -58.4156 },
  { iata: "PTY", icao: "MPTO", name: "Tocumen Intl", city: "Panama City", country: "PA", lat: 9.0714, lon: -79.3835 },
  { iata: "SJO", icao: "MROC", name: "Juan Santamaria Intl", city: "San Jose", country: "CR", lat: 9.9939, lon: -84.2088 },
];

const AIRPORT_BY_IATA = new Map<string, AirportInfo>();
for (const entry of MAJOR_AIRPORTS) {
  AIRPORT_BY_IATA.set(entry.iata, {
    iata: entry.iata,
    icao: entry.icao,
    name: entry.name,
    city: entry.city,
    country: entry.country,
    latitude: entry.lat,
    longitude: entry.lon,
  });
}

const DEG_TO_RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371.0088;

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const rLat1 = lat1 * DEG_TO_RAD;
  const rLat2 = lat2 * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const a = sinLat * sinLat + Math.cos(rLat1) * Math.cos(rLat2) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function findAirportByIata(iata: string): AirportInfo | null {
  const normalized = iata.trim().toUpperCase();
  return AIRPORT_BY_IATA.get(normalized) ?? null;
}

export function findNearestAirports(
  latitude: number,
  longitude: number,
  limit = 5,
  maxDistanceKm = 400
): AirportInfo[] {
  const ranked: AirportInfo[] = [];

  for (const entry of MAJOR_AIRPORTS) {
    const distanceKm = haversineDistanceKm(latitude, longitude, entry.lat, entry.lon);
    if (distanceKm <= maxDistanceKm) {
      ranked.push({
        iata: entry.iata,
        icao: entry.icao,
        name: entry.name,
        city: entry.city,
        country: entry.country,
        latitude: entry.lat,
        longitude: entry.lon,
        distanceKm: Math.round(distanceKm * 10) / 10,
      });
    }
  }

  ranked.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  if (ranked.length > 0) {
    return ranked.slice(0, limit);
  }

  // Fallback when observer is far from any listed hub: return absolute closest hubs.
  return MAJOR_AIRPORTS.map((entry) => ({
    iata: entry.iata,
    icao: entry.icao,
    name: entry.name,
    city: entry.city,
    country: entry.country,
    latitude: entry.lat,
    longitude: entry.lon,
    distanceKm:
      Math.round(haversineDistanceKm(latitude, longitude, entry.lat, entry.lon) * 10) / 10,
  }))
    .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
    .slice(0, limit);
}
