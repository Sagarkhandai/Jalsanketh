import {
  HistoricalEvent,
  MonitoringLocation,
  PublicAdvisory,
  ReservoirResource,
  TrajectoryPoint,
} from '../types/hydromet';

const EMPTY_STEPS: Array<{ hourOffset: number; label: string; isForecast: boolean }> = [
  { hourOffset: -24, label: '-24h', isForecast: false },
  { hourOffset: -18, label: '-18h', isForecast: false },
  { hourOffset: -12, label: '-12h', isForecast: false },
  { hourOffset: -6, label: '-6h', isForecast: false },
  { hourOffset: 0, label: 'Current', isForecast: false },
  { hourOffset: 6, label: '+6h', isForecast: true },
  { hourOffset: 12, label: '+12h', isForecast: true },
  { hourOffset: 18, label: '+18h', isForecast: true },
  { hourOffset: 24, label: '+24h', isForecast: true },
  { hourOffset: 36, label: '+36h', isForecast: true },
  { hourOffset: 48, label: '+48h', isForecast: true },
];

export function createEmptyTrajectory(): TrajectoryPoint[] {
  return EMPTY_STEPS.map((s) => ({
    hourOffset: s.hourOffset,
    label: s.label,
    rainfall24hMm: null,
    isForecast: s.isForecast,
  }));
}

interface RawStationMeta {
  id: string;
  code: string;
  name: string;
  district: string;
  basin: string;
  subBasin: string;
  lat: number;
  lon: number;
  gridLat: number;
  gridLon: number;
  elevationM: number;
  worldPos: [number, number];
  isFeatured: boolean;
}

// 24 Authentic NWDP Odisha Monitoring Stations from data/processed/odisha_stations.csv
const RAW_STATIONS: RawStationMeta[] = [
  { id: 'OD001', code: 'OD001', name: 'Barunadihi/Dharuadihi', district: 'SUNDARGARH', basin: 'Brahmani–Ib', subBasin: 'Upper Ib Catchment', lat: 21.9947, lon: 84.2233, gridLat: 22.0, gridLon: 84.25, elevationM: 240, worldPos: [-3.58, -10.5], isFeatured: false },
  { id: 'OD002', code: 'OD002', name: 'Basta_2', district: 'Baleshwar', basin: 'Subarnarekha', subBasin: 'Northern Coastal Plain', lat: 21.6967, lon: 87.0599, gridLat: 21.75, gridLon: 87.0, elevationM: 18, worldPos: [15.71, -8.48], isFeatured: true },
  { id: 'OD003', code: 'OD003', name: 'Belbahali_1', district: 'KENDUJHAR', basin: 'Baitarani', subBasin: 'Keonjhar Highlands', lat: 21.160833, lon: 86.120556, gridLat: 21.25, gridLon: 86.0, elevationM: 92, worldPos: [9.32, -4.83], isFeatured: false },
  { id: 'OD004', code: 'OD004', name: 'Chandrapur_2', district: 'RAYAGADA', basin: 'Vansadhara', subBasin: 'Eastern Ghats', lat: 19.598612, lon: 83.881911, gridLat: 19.5, gridLon: 84.0, elevationM: 310, worldPos: [-5.9, 5.79], isFeatured: false },
  { id: 'OD005', code: 'OD005', name: 'Dasarathpur_1', district: 'JAJAPUR', basin: 'Baitarani–Brahmani', subBasin: 'Deltaic Plain', lat: 20.831141, lon: 86.451442, gridLat: 20.75, gridLon: 86.5, elevationM: 16, worldPos: [11.57, -2.59], isFeatured: false },
  { id: 'OD006', code: 'OD006', name: 'Deogaon/ Dhamanmunda', district: 'BARGARH', basin: 'Mahanadi–Jira', subBasin: 'Hirakud Command Plain', lat: 21.372478, lon: 83.5695, gridLat: 21.25, gridLon: 83.5, elevationM: 175, worldPos: [-8.03, -6.27], isFeatured: false },
  { id: 'OD007', code: 'OD007', name: 'Ganjam_1', district: 'GANJAM', basin: 'Rushikulya', subBasin: 'Southern Coastal Delta', lat: 19.382405, lon: 85.071215, gridLat: 19.5, gridLon: 85.0, elevationM: 15, worldPos: [2.18, 7.26], isFeatured: true },
  { id: 'OD008', code: 'OD008', name: 'Hatibari_1', district: 'KENDUJHAR', basin: 'Baitarani', subBasin: 'Upper Baitarani', lat: 21.7885, lon: 85.7897, gridLat: 21.75, gridLon: 85.75, elevationM: 420, worldPos: [7.07, -9.1], isFeatured: false },
  { id: 'OD009', code: 'OD009', name: 'Kadaligarh_1', district: 'SAMBALPUR', basin: 'Upper Mahanadi', subBasin: 'Rairakhol Valley', lat: 20.954618, lon: 84.311487, gridLat: 21.0, gridLon: 84.25, elevationM: 165, worldPos: [-2.98, -3.43], isFeatured: false },
  { id: 'OD010', code: 'OD010', name: 'Kaniha_1', district: 'ANUGUL', basin: 'Brahmani–Mahanadi', subBasin: 'Central Valley', lat: 21.093075, lon: 85.057357, gridLat: 21.0, gridLon: 85.0, elevationM: 132, worldPos: [2.09, -4.37], isFeatured: false },
  { id: 'OD011', code: 'OD011', name: 'Kasipur_1', district: 'RAYAGADA', basin: 'Nagavali–Indravati', subBasin: 'Southern Eastern Ghats', lat: 19.357982, lon: 83.110129, gridLat: 19.25, gridLon: 83.0, elevationM: 640, worldPos: [-11.15, 7.43], isFeatured: true },
  { id: 'OD012', code: 'OD012', name: 'Kelo_1', district: 'JHARSUGUDA', basin: 'Ib–Mahanadi', subBasin: 'Ib Tributary Basin', lat: 21.733698, lon: 83.518177, gridLat: 21.75, gridLon: 83.5, elevationM: 218, worldPos: [-8.38, -8.73], isFeatured: true },
  { id: 'OD013', code: 'OD013', name: 'Khalikote', district: 'GANJAM', basin: 'Chilika–Rushikulya', subBasin: 'Chilika Fringe', lat: 19.60782, lon: 85.076857, gridLat: 19.5, gridLon: 85.0, elevationM: 24, worldPos: [2.22, 5.73], isFeatured: false },
  { id: 'OD014', code: 'OD014', name: 'Khanditar_1', district: 'JAJAPUR', basin: 'Brahmani–Baitarani', subBasin: 'Jajpur Plain', lat: 20.854241, lon: 86.204687, gridLat: 20.75, gridLon: 86.25, elevationM: 20, worldPos: [9.89, -2.75], isFeatured: false },
  { id: 'OD015', code: 'OD015', name: 'Koira_1', district: 'SUNDARGARH', basin: 'Brahmani', subBasin: 'Koida Highlands', lat: 21.90886, lon: 85.252849, gridLat: 22.0, gridLon: 85.25, elevationM: 540, worldPos: [3.42, -9.92], isFeatured: false },
  { id: 'OD016', code: 'OD016', name: 'Malaguni Bridge', district: 'KHORDHA', basin: 'Mahanadi–Daya', subBasin: 'Chilika–Khordha Corridor', lat: 20.025355, lon: 85.521241, gridLat: 20.0, gridLon: 85.5, elevationM: 32, worldPos: [5.24, 2.89], isFeatured: true },
  { id: 'OD017', code: 'OD017', name: 'Maneswar_1', district: 'SAMBALPUR', basin: 'Upper Mahanadi', subBasin: 'Hirakud Catchment', lat: 21.405384, lon: 83.986172, gridLat: 21.5, gridLon: 84.0, elevationM: 162, worldPos: [-5.19, -6.5], isFeatured: true },
  { id: 'OD018', code: 'OD018', name: 'Morada_1', district: 'MAYURBHANJ', basin: 'Budhabalanga', subBasin: 'Simlipal Piedmont', lat: 21.850405, lon: 86.938393, gridLat: 21.75, gridLon: 87.0, elevationM: 52, worldPos: [14.88, -9.52], isFeatured: false },
  { id: 'OD019', code: 'OD019', name: 'Nandighar', district: 'GANJAM', basin: 'Rushikulya', subBasin: 'Bhanjanagar Upland', lat: 19.6522, lon: 84.597301, gridLat: 19.75, gridLon: 84.5, elevationM: 96, worldPos: [-1.04, 5.43], isFeatured: false },
  { id: 'OD020', code: 'OD020', name: 'Raighar', district: 'Nabarangapur', basin: 'Indravati–Tel', subBasin: 'South-Western Plateau', lat: 19.8864, lon: 82.0727, gridLat: 20.0, gridLon: 82.0, elevationM: 590, worldPos: [-18.21, 3.83], isFeatured: false },
  { id: 'OD021', code: 'OD021', name: 'Ramanaguda_1', district: 'RAYAGADA', basin: 'Vansadhara', subBasin: 'Rayagada Valley', lat: 19.212206, lon: 83.672554, gridLat: 19.25, gridLon: 83.75, elevationM: 185, worldPos: [-7.33, 8.42], isFeatured: false },
  { id: 'OD022', code: 'OD022', name: 'Sagjuri / Hariharjore', district: 'SONAPUR', basin: 'Middle Mahanadi', subBasin: 'Hariharjore Dam Site', lat: 21.039993, lon: 84.007206, gridLat: 21.0, gridLon: 84.0, elevationM: 142, worldPos: [-5.05, -4.01], isFeatured: false },
  { id: 'OD023', code: 'OD023', name: 'Tangi_1', district: 'CUTTACK', basin: 'Mahanadi Delta', subBasin: 'Naraj–Jobra Apex', lat: 20.56, lon: 85.992778, gridLat: 20.5, gridLon: 86.0, elevationM: 28, worldPos: [8.45, -0.75], isFeatured: true },
  { id: 'OD024', code: 'OD024', name: 'Titilagarh', district: 'BALANGIR', basin: 'Tel–Suktel', subBasin: 'Western Upland', lat: 20.280168, lon: 83.152988, gridLat: 20.25, gridLon: 83.25, elevationM: 215, worldPos: [-10.86, 1.15], isFeatured: false },
];

export const ALL_LOCATIONS: MonitoringLocation[] = RAW_STATIONS.map((s) => ({
  ...s,
  conditions: {
    tempC: null,
    humidityPct: null,
    pressureHpa: null,
    windKmh: null,
  },
  soilMoisturePct: null,
  trajectory: createEmptyTrajectory(),
  dataAvailable: false,
}));

export const INITIAL_ADVISORIES: PublicAdvisory[] = [];

export const INITIAL_RESOURCES: ReservoirResource[] = [
  {
    id: 'hirakud-dam',
    name: 'Hirakud Reservoir & Spillway',
    basin: 'Upper Mahanadi',
    totalGates: 64,
    fullLevelFt: 630.0,
    telemetryAvailable: false,
    telemetryStatus: 'Live reservoir stage and spillway gate feed unavailable (requires CWC / Odisha WRD feed)',
  },
  {
    id: 'naraj-barrage',
    name: 'Naraj Delta Barrage',
    basin: 'Mahanadi Delta',
    totalGates: 32,
    fullLevelFt: null,
    telemetryAvailable: false,
    telemetryStatus: 'Live barrage pond level and discharge telemetry unavailable',
  },
  {
    id: 'jobra-headworks',
    name: 'Jobra Headworks & Anicut',
    basin: 'Cuttack–Kathajodi',
    totalGates: 24,
    fullLevelFt: null,
    telemetryAvailable: false,
    telemetryStatus: 'Live headworks gauge feed unavailable',
  },
  {
    id: 'keonjhar-weir',
    name: 'Upper Baitarani Weir',
    basin: 'Upper Baitarani',
    totalGates: 16,
    fullLevelFt: null,
    telemetryAvailable: false,
    telemetryStatus: 'Live tributary weir telemetry unavailable',
  },
];

export const HISTORICAL_EVENTS: HistoricalEvent[] = [
  {
    id: 'aug-2023',
    title: 'August 2023 Monsoon Trough',
    dateLabel: '14 Aug 2023 · ERA5 Reanalysis',
    startDate: '2023-08-12',
    endDate: '2023-08-16',
    peakHourPrefix: '2023-08-14T09',
    basinFocus: 'Upper Mahanadi & Sambalpur',
    peakLocationCode: 'OD017',
    description:
      'Active monsoon trough across upper Mahanadi catchment and Sambalpur–Jharsuguda, retrieved from Open-Meteo ERA5 hourly reanalysis.',
  },
  {
    id: 'aug-2022',
    title: 'August 2022 Mahanadi Flood',
    dateLabel: '15 Aug 2022 · ERA5 Reanalysis',
    startDate: '2022-08-13',
    endDate: '2022-08-17',
    peakHourPrefix: '2022-08-15T11',
    basinFocus: 'Cuttack & Kendrapara Delta',
    peakLocationCode: 'OD023',
    description:
      'Sustained basin-wide August 2022 monsoon episode across the Mahanadi distributaries, retrieved from Open-Meteo ERA5 reanalysis.',
  },
  {
    id: 'may-2021',
    title: 'Cyclone Yaas Landfall (2021)',
    dateLabel: '26 May 2021 · ERA5 Reanalysis',
    startDate: '2021-05-24',
    endDate: '2021-05-28',
    peakHourPrefix: '2021-05-26T09',
    basinFocus: 'Balasore & Baitarani Coast',
    peakLocationCode: 'OD002',
    description:
      'Severe cyclonic storm landfall near Dhamra and Balasore on 26 May 2021, retrieved from Open-Meteo ERA5 reanalysis.',
  },
  {
    id: 'may-2019',
    title: 'Cyclone Fani Landfall (2019)',
    dateLabel: '03 May 2019 · ERA5 Reanalysis',
    startDate: '2019-05-01',
    endDate: '2019-05-05',
    peakHourPrefix: '2019-05-03T08',
    basinFocus: 'Khordha–Puri Corridor',
    peakLocationCode: 'OD016',
    description:
      'Extremely severe cyclonic storm landfall along the Puri–Khordha coastline on 3 May 2019, retrieved from Open-Meteo ERA5 reanalysis.',
  },
];
