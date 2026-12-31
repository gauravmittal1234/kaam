/**
 * Towns, areas and states of India beyond the cities everybody lists: an employer writes
 * "Whitefield" or "Hosur" as often as "Bengaluru". Words only, safe in the browser.
 */

const TOWNS: Record<string, string> = {
  'Andhra Pradesh':
    'Tirupati;Nellore;Kurnool;Rajahmundry=rajamahendravaram;Kakinada;Anantapur;Kadapa;Ongole;Eluru;Vizianagaram;Srikakulam;Amaravati;Sri City=sricity',
  'Arunachal Pradesh': 'Itanagar',
  Assam: 'Dibrugarh;Silchar;Jorhat;Tezpur;Tinsukia',
  Bihar: 'Gaya;Muzaffarpur;Bhagalpur;Darbhanga;Begusarai;Purnia',
  Chhattisgarh: 'Bhilai;Bilaspur;Korba;Durg',
  Gujarat:
    'Bhavnagar;Jamnagar;Junagadh;Anand;Bharuch;Ankleshwar;Vapi;Gandhidham;Mundra;Morbi;Mehsana;Navsari;Halol;Dahej;Valsad',
  Haryana:
    'Karnal;Panipat;Ambala;Hisar;Rohtak;Sonipat=sonepat;Yamunanagar;Kurukshetra;Rewari;Bawal',
  'Himachal Pradesh': 'Shimla;Baddi;Dharamshala;Solan;Mandi',
  'Jammu and Kashmir': 'Srinagar;Jammu',
  Jharkhand: 'Dhanbad;Bokaro;Hazaribagh;Deoghar',
  Karnataka:
    'Udupi;Manipal;Belagavi=belgaum;Davanagere=davangere;Ballari=bellary;Shivamogga=shimoga;Tumakuru=tumkur;Kalaburagi=gulbarga;Hassan;Mandya;Bidar;Vijayapura=bijapur;Kolar;Dharwad',
  Kerala:
    'Thrissur=trichur;Kollam=quilon;Kannur=cannanore;Palakkad=palghat;Alappuzha=alleppey;Kottayam;Malappuram;Kasaragod',
  Ladakh: 'Leh',
  'Madhya Pradesh': 'Ujjain;Dewas;Pithampur;Sagar;Satna;Rewa;Ratlam;Singrauli',
  Maharashtra:
    'Solapur=sholapur;Amravati;Nanded;Sangli;Satara;Ahmednagar=ahilyanagar;Jalgaon;Akola;Latur;Ratnagiri;Chandrapur;Dhule;Palghar;Boisar;Wardha',
  Manipur: 'Imphal',
  Meghalaya: 'Shillong',
  Mizoram: 'Aizawl',
  Nagaland: 'Kohima;Dimapur',
  Odisha:
    'Rourkela;Cuttack;Sambalpur;Berhampur=brahmapur;Puri;Jharsuguda;Angul;Paradip=paradeep;Balasore',
  Punjab: 'Patiala;Bathinda=bhatinda;Hoshiarpur;Pathankot;Moga;Phagwara;Rajpura',
  Rajasthan: 'Kota;Ajmer;Bikaner;Alwar;Bhilwara;Neemrana;Bhiwadi;Sikar;Jaisalmer;Pilani',
  Sikkim: 'Gangtok',
  'Tamil Nadu':
    'Hosur;Salem;Erode;Tiruppur=tirupur;Vellore;Tirunelveli;Thoothukudi=tuticorin;Thanjavur=tanjore;Dindigul;Karur;Namakkal;Ranipet;Nagercoil;Krishnagiri;Cuddalore;Sivakasi;Ooty=udhagamandalam',
  Telangana: 'Karimnagar;Nizamabad;Khammam;Mahbubnagar;Ramagundam;Zaheerabad',
  Tripura: 'Agartala',
  'Uttar Pradesh':
    'Jhansi;Aligarh;Bareilly;Gorakhpur;Moradabad;Mathura;Saharanpur;Ayodhya;Firozabad;Muzaffarnagar;Rampur;Hapur',
  Uttarakhand: 'Haldwani;Haridwar;Roorkee;Rudrapur;Rishikesh;Pantnagar;Nainital;Kashipur',
  'West Bengal':
    'Durgapur;Asansol;Haldia;Kharagpur;Darjeeling;Malda;Bardhaman=burdwan;Kalyani;Jalpaiguri',
  'Andaman and Nicobar Islands': 'Port Blair',
  'Dadra and Nagar Haveli and Daman and Diu': 'Silvassa;Daman',
};

/** Under the spelling of `INDIA_CITIES`, as people there would say which city they work in. */
const AREAS: Record<string, string> = {
  Bengaluru:
    'Whitefield;Koramangala;Indiranagar;HSR Layout;Electronic City=electronics city;Marathahalli;Bellandur;Sarjapur;Hebbal;Yelahanka;Jayanagar;JP Nagar;Banashankari;Bommanahalli;Mahadevapura;Peenya;Bommasandra;Devanahalli;BTM Layout;Malleshwaram;Rajajinagar;Manyata Tech Park;Domlur;KR Puram;Hoskote;Nelamangala;Bidadi',
  Mumbai:
    'Andheri East;Andheri West;Andheri;Bandra Kurla Complex=bkc;Bandra;Powai;Lower Parel;Goregaon;Malad;Kandivali;Borivali;Worli;Nariman Point;Vikhroli;Ghatkopar;Kurla;Chembur;Mulund;Dadar;Vile Parle;Santacruz;Airoli;Vashi;Belapur;Ghansoli;Turbhe;Panvel;Bhiwandi;Kalyan;Dombivli=dombivali;Vasai;Virar;Mira Road;Ambernath;Badlapur;Taloja',
  'Delhi NCR':
    'Manesar;Connaught Place;Okhla;Saket;Nehru Place;Aerocity;Janakpuri;Karol Bagh;Lajpat Nagar;Rohini;Pitampura;Hauz Khas;Cyber City;Udyog Vihar;Golf Course Road;Sohna;Dharuhera;Bahadurgarh;Kundli',
  Hyderabad:
    'Hitec City=hi-tech city=hitech city=hi tech city;Gachibowli;Madhapur;Kondapur;Banjara Hills;Jubilee Hills;Begumpet;Kukatpally;Uppal;Miyapur;Nanakramguda;Shamshabad;Patancheru;Genome Valley;Ameerpet;Somajiguda',
  Pune: 'Hinjewadi=hinjawadi;Kharadi;Baner;Viman Nagar;Magarpatta;Hadapsar;Wakad;Kothrud;Shivajinagar;Pimpri Chinchwad=pimpri-chinchwad;Pimpri;Chinchwad;Chakan;Talegaon;Ranjangaon;Yerwada;Kalyani Nagar;Koregaon Park;Bhosari;Balewadi',
  Chennai:
    'Sriperumbudur;Guindy;Velachery;Ambattur;Taramani;Sholinganallur;Siruseri;Perungudi;Porur;T Nagar=t. nagar;Nungambakkam;Adyar;Anna Nagar;Tambaram;Oragadam;Maraimalai Nagar;Chengalpattu;Thoraipakkam;Kanchipuram;Avadi',
  Kolkata: 'Salt Lake Sector V=salt lake sector 5;Rajarhat;Howrah;Bidhannagar;Dankuni',
  Ahmedabad: 'Sanand;Prahlad Nagar;Changodar;GIFT City',
  Chandigarh: 'Panchkula;Zirakpur;Dera Bassi;Kharar',
  Kochi: 'Kakkanad;Infopark;Edappally;Aluva;Ernakulam;Kalamassery',
  Thiruvananthapuram: 'Technopark;Kazhakootam=kazhakuttam',
  Goa: 'Margao=madgaon;Vasco da Gama;Mapusa;Verna',
  Jaipur: 'Sitapura;Mansarovar',
  Lucknow: 'Gomti Nagar;Hazratganj',
  Raipur: 'Naya Raipur=nava raipur',
  Bhubaneswar: 'Khordha=khurda',
  Aurangabad: 'Waluj',
  Kanpur: 'Unnao',
};

/** Other names a state goes by. The states with one of the big cities only are here too. */
const STATE_NAMES: Record<string, string> = {
  Goa: '',
  Odisha: 'orissa',
  Uttarakhand: 'uttaranchal',
  'Jammu and Kashmir': 'jammu & kashmir|kashmir',
  'Andaman and Nicobar Islands': 'andaman',
  Puducherry: 'pondicherry',
};
/** Names of places in other countries as well: read only with their state beside them. */
const ALSO_ABROAD = new Set(['salem']);

export interface IndiaTown {
  name: string;
  state: string;
}
export interface IndiaArea {
  name: string;
  /** The city it is part of. */
  city: string;
}

const each = <T>(lists: Record<string, string>, make: (name: string, of: string) => T) =>
  Object.entries(lists).flatMap(([of, all]) =>
    all.split(';').map((one) => {
      const [name = '', ...others] = one.split('=');
      return { names: [name.toLowerCase(), ...others], is: make(name, of) };
    }),
  );
const towns = each(TOWNS, (name, state): IndiaTown => ({ name, state }));
const areas = each(AREAS, (name, city): IndiaArea => ({ name, city }));

export const INDIA_TOWNS: IndiaTown[] = towns.map(({ is }) => is);
export const INDIA_AREAS: IndiaArea[] = areas.map(({ is }) => is);
export const INDIA_STATES: string[] = [
  ...new Set([...Object.keys(TOWNS), ...Object.keys(STATE_NAMES)]),
].sort();

const TOWN = new Map(towns.flatMap(({ names, is }) => names.map((name) => [name, is] as const)));
const AREA = new Map(areas.flatMap(({ names, is }) => names.map((name) => [name, is] as const)));
const STATE = new Map(
  INDIA_STATES.flatMap((state) =>
    [state.toLowerCase(), ...(STATE_NAMES[state] ?? '').split('|')]
      .filter(Boolean)
      .map((name) => [name, state] as const),
  ),
);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The longest name first: "Andheri East" before "Andheri". */
const among = (names: Iterable<string>) =>
  new RegExp(
    `(?<!\\p{L})(?:${[...names]
      .sort((a, b) => b.length - a.length)
      .map(escape)
      .join('|')})(?!\\p{L})`,
    'iu',
  );
const TOWNS_IN = among([...TOWN.keys()].filter((name) => !ALSO_ABROAD.has(name)));
const ANY_TOWN_IN = among(TOWN.keys());
const AREAS_IN = among(AREA.keys());
const STATES_IN = among(STATE.keys());

const found = <T>(pattern: RegExp, names: Map<string, T>, text: string): T | null =>
  names.get(pattern.exec(text)?.[0].toLowerCase() ?? '') ?? null;

export const areaIn = (text: string): IndiaArea | null => found(AREAS_IN, AREA, text);
export const stateIn = (text: string): string | null => found(STATES_IN, STATE, text);
export const townIn = (text: string): IndiaTown | null =>
  found(stateIn(text) ? ANY_TOWN_IN : TOWNS_IN, TOWN, text);
/** The same for words that are the name and nothing else. */
export const areaNamed = (text: string): IndiaArea | null =>
  AREA.get(text.trim().toLowerCase()) ?? null;
export const townNamed = (text: string): IndiaTown | null =>
  TOWN.get(text.trim().toLowerCase()) ?? null;
export const stateNamed = (text: string): string | null =>
  STATE.get(text.trim().toLowerCase()) ?? null;
