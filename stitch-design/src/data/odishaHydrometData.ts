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
  elevationM: number;
  worldPos: [number, number];
  isFeatured: boolean;
}

const RAW_STATIONS: RawStationMeta[] = [
  {
    id: 'sb-09',
    code: 'SB-09',
    name: 'Sambalpur',
    district: 'Sambalpur',
    basin: 'Upper Mahanadi',
    subBasin: 'Hirakud Catchment',
    lat: 21.4669,
    lon: 83.9812,
    elevationM: 178,
    worldPos: [-12.5, -4.5],
    isFeatured: true,
  },
  {
    id: 'ct-03',
    code: 'CT-03',
    name: 'Cuttack',
    district: 'Cuttack',
    basin: 'Mahanadi Delta',
    subBasin: 'Naraj Delta Apex',
    lat: 20.4625,
    lon: 85.883,
    elevationM: 36,
    worldPos: [8.5, 1.2],
    isFeatured: true,
  },
  {
    id: 'kd-07',
    code: 'KD-07',
    name: 'Kendrapara',
    district: 'Kendrapara',
    basin: 'Mahanadi–Brahmani',
    subBasin: 'Coastal Alluvium',
    lat: 20.501,
    lon: 86.422,
    elevationM: 13,
    worldPos: [15.5, 0.4],
    isFeatured: true,
  },
  {
    id: 'pu-02',
    code: 'PU-02',
    name: 'Puri',
    district: 'Puri',
    basin: 'Chilika–Kushabhadra',
    subBasin: 'Coastal Plain',
    lat: 19.8135,
    lon: 85.8312,
    elevationM: 9,
    worldPos: [11.2, 8.2],
    isFeatured: true,
  },
  {
    id: 'bb-01',
    code: 'BB-01',
    name: 'Bhubaneswar',
    district: 'Khordha',
    basin: 'Kuakhai–Daya',
    subBasin: 'Urban Watershed',
    lat: 20.2961,
    lon: 85.8245,
    elevationM: 45,
    worldPos: [9.4, 4.9],
    isFeatured: true,
  },
  {
    id: 'bl-12',
    code: 'BL-12',
    name: 'Balasore',
    district: 'Balasore',
    basin: 'Subarnarekha',
    subBasin: 'Northern Coast',
    lat: 21.4934,
    lon: 86.9335,
    elevationM: 16,
    worldPos: [16.8, -8.5],
    isFeatured: true,
  },
  {
    id: 'kp-19',
    code: 'KP-19',
    name: 'Koraput',
    district: 'Koraput',
    basin: 'Indravati–Sabari',
    subBasin: 'Eastern Ghats',
    lat: 18.8135,
    lon: 82.7123,
    elevationM: 870,
    worldPos: [-11.8, 12.6],
    isFeatured: true,
  },
  { id: 'sg-04', code: 'SG-04', name: 'Sundargarh', district: 'Sundargarh', basin: 'Ib–Mahanadi', subBasin: 'Sundargarh Plain', lat: 22.1167, lon: 84.0306, elevationM: 243, worldPos: [-13.2, -11.4], isFeatured: false },
  { id: 'jh-05', code: 'JH-05', name: 'Jharsuguda', district: 'Jharsuguda', basin: 'Ib Tributary', subBasin: 'Jharsuguda Plain', lat: 21.8554, lon: 84.0062, elevationM: 218, worldPos: [-13.5, -8.2], isFeatured: false },
  { id: 'bg-06', code: 'BG-06', name: 'Bargarh', district: 'Bargarh', basin: 'Jira–Mahanadi', subBasin: 'Bargarh Plain', lat: 21.335, lon: 83.619, elevationM: 171, worldPos: [-17.4, -3.4], isFeatured: false },
  { id: 'an-08', code: 'AN-08', name: 'Angul', district: 'Angul', basin: 'Brahmani–Mahanadi', subBasin: 'Angul Plain', lat: 20.8409, lon: 85.1012, elevationM: 195, worldPos: [-1.4, -1.6], isFeatured: false },
  { id: 'dk-10', code: 'DK-10', name: 'Dhenkanal', district: 'Dhenkanal', basin: 'Lower Brahmani', subBasin: 'Dhenkanal Plain', lat: 20.659, lon: 85.596, elevationM: 82, worldPos: [4.2, -0.4], isFeatured: false },
  { id: 'kj-11', code: 'KJ-11', name: 'Keonjhar', district: 'Keonjhar', basin: 'Upper Baitarani', subBasin: 'Keonjhar Plateau', lat: 21.6289, lon: 85.5817, elevationM: 480, worldPos: [3.6, -9.2], isFeatured: false },
  { id: 'bp-13', code: 'BP-13', name: 'Baripada', district: 'Mayurbhanj', basin: 'Budhabalanga', subBasin: 'Mayurbhanj Plain', lat: 21.932, lon: 86.726, elevationM: 48, worldPos: [13.4, -11.2], isFeatured: false },
  { id: 'bh-14', code: 'BH-14', name: 'Bhadrak', district: 'Bhadrak', basin: 'Baitarani Delta', subBasin: 'Bhadrak Plain', lat: 21.057, lon: 86.496, elevationM: 23, worldPos: [14.1, -4.6], isFeatured: false },
  { id: 'jj-15', code: 'JJ-15', name: 'Jajpur', district: 'Jajpur', basin: 'Baitarani–Brahmani', subBasin: 'Jajpur Plain', lat: 20.848, lon: 86.337, elevationM: 18, worldPos: [11.8, -2.5], isFeatured: false },
  { id: 'jg-16', code: 'JG-16', name: 'Jagatsinghpur', district: 'Jagatsinghpur', basin: 'Devi–Mahanadi', subBasin: 'Coastal Delta', lat: 20.254, lon: 86.171, elevationM: 15, worldPos: [13.2, 3.8], isFeatured: false },
  { id: 'ny-17', code: 'NY-17', name: 'Nayagarh', district: 'Nayagarh', basin: 'Brutanga–Mahanadi', subBasin: 'Nayagarh Valley', lat: 20.128, lon: 85.096, elevationM: 178, worldPos: [1.8, 4.4], isFeatured: false },
  { id: 'ph-18', code: 'PH-18', name: 'Phulbani', district: 'Kandhamal', basin: 'Tel–Mahanadi', subBasin: 'Kandhamal Highlands', lat: 20.471, lon: 84.234, elevationM: 485, worldPos: [-7.2, 2.2], isFeatured: false },
  { id: 'bl-20', code: 'BL-20', name: 'Bolangir', district: 'Balangir', basin: 'Suktel–Tel', subBasin: 'Balangir Plain', lat: 20.701, lon: 83.485, elevationM: 183, worldPos: [-16.6, 1.4], isFeatured: false },
  { id: 'bn-21', code: 'BN-21', name: 'Bhawanipatna', district: 'Kalahandi', basin: 'Upper Tel', subBasin: 'Kalahandi Basin', lat: 19.907, lon: 83.164, elevationM: 248, worldPos: [-16.2, 6.8], isFeatured: false },
  { id: 'ch-22', code: 'CH-22', name: 'Chatrapur', district: 'Ganjam', basin: 'Rushikulya Delta', subBasin: 'Ganjam Coast', lat: 19.355, lon: 84.987, elevationM: 18, worldPos: [2.4, 11.4], isFeatured: false },
  { id: 'rg-23', code: 'RG-23', name: 'Rayagada', district: 'Rayagada', basin: 'Nagavali', subBasin: 'Rayagada Valley', lat: 19.171, lon: 83.416, elevationM: 207, worldPos: [-9.2, 10.6], isFeatured: false },
  { id: 'mk-24', code: 'MK-24', name: 'Malkangiri', district: 'Malkangiri', basin: 'Sabari–Sileru', subBasin: 'Malkangiri Basin', lat: 18.348, lon: 81.883, elevationM: 195, worldPos: [-19.4, 15.2], isFeatured: false },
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
    basinFocus: 'Mahanadi & Coastal Odisha',
    peakLocationCode: 'SB-09',
    description:
      'Active monsoon trough across upper Mahanadi catchment and Sambalpur, retrieved from Open-Meteo ERA5 hourly reanalysis.',
  },
  {
    id: 'aug-2022',
    title: 'August 2022 Mahanadi Flood',
    dateLabel: '15 Aug 2022 · ERA5 Reanalysis',
    startDate: '2022-08-13',
    endDate: '2022-08-17',
    peakHourPrefix: '2022-08-15T11',
    basinFocus: 'Cuttack & Kendrapara Delta',
    peakLocationCode: 'CT-03',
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
    peakLocationCode: 'BL-12',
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
    basinFocus: 'Puri & Chilika Corridor',
    peakLocationCode: 'PU-02',
    description:
      'Extremely severe cyclonic storm landfall along the Puri–Chilika coastline on 3 May 2019, retrieved from Open-Meteo ERA5 reanalysis.',
  },
];

export const MODEL_PERFORMANCE_METRICS = {
  modelName: 'Hydro-Meteorological Ensemble Pipeline',
  validationAvailable: false,
  unavailableReason:
    'Model validation scores (R², RMSE, skill gain, and feature attributions) are unavailable until an external trained ML evaluation service and IMD ground-truth verification feed are connected.',
  liveWeatherSource: 'Open-Meteo ECMWF / GFS NWP & ERA5 Reanalysis API',
};
