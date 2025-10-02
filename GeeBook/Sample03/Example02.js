/*********************************************************
 * 서울 DEM 분석: 고도(Elevation) · 경사(Slope) · 음영(Hillshade)
 * - DEM: SRTM 30 m (USGS/SRTMGL1_003)
 * - 결과: 지도 표시 + Google Drive로 Export (GeoTIFF)
 *********************************************************/

// 0) 서울시 경계 불러오기 (GAUL level2 → 'Seoul' → dissolve)
var boudary   = ee.FeatureCollection('FAO/GAUL/2015/level2');
var seoulFC = boudary.filter(ee.Filter.and(
  ee.Filter.eq('ADM0_NAME', 'Republic of Korea'),
  ee.Filter.eq('ADM1_NAME', 'Seoul')
));
var seoul = seoulFC.geometry().dissolve();

// 1) DEM 로드 및 클립 (SRTM 30 m)
var dem = ee.Image('USGS/SRTMGL1_003').clip(seoul);  // 단위: m

// 2) 지형 파생량 계산 (경사, 방위, 음영기복)
var terrain   = ee.Terrain.products(dem);  // aspect, slope, hillshade, elevation
var slopeDeg  = terrain.select('slope');       // 도(°)
var hillshade = terrain.select('hillshade');   // 0–255 (조명 모델)

// 3) 지도 표시
Map.setOptions('HYBRID');
Map.centerObject(seoul, 10);
Map.addLayer(seoul, {color:'yellow'}, 'Seoul Boundary');

Map.addLayer(
  dem, {min:0, max:1000, palette:['#f7fcf5','#c7e9c0','#74c476','#238b45','#00441b']},
  'Elevation (m)'
);
Map.addLayer(
  slopeDeg, {min:0, max:45, palette:['#ffffe5','#fee391','#fec44f','#fe9929','#d95f0e','#993404']},
  'Slope (degree)'
);
Map.addLayer(
  hillshade, {min:0, max:255},
  'Hillshade'
);

// 4) (선택) 하나의 스택 이미지로 합치기
var stack = dem.rename('elevation')
  .addBands(slopeDeg.rename('slope_deg'))
  .addBands(hillshade.rename('hillshade'));

// 5) Google Drive로 내보내기(GeoTIFF)
// - 폴더 이름은 필요하면 바꾸세요(없으면 자동 생성 시도)
var FOLDER = 'GEE_Seoul_DEM';

// 5-1) 고도
Export.image.toDrive({
  image: dem.toFloat(),  // float로 저장(선택)
  description: 'Seoul_Elevation_SRTM_30m',
  folder: FOLDER,
  fileNamePrefix: 'Seoul_Elevation_SRTM_30m',
  region: seoul,
  scale: 30,             // SRTM 해상도
  crs: 'EPSG:4326',      // (선택) 좌표계
  maxPixels: 1e13
});

// 5-2) 경사(도)
Export.image.toDrive({
  image: slopeDeg.toFloat(),
  description: 'Seoul_Slope_deg_SRTM_30m',
  folder: FOLDER,
  fileNamePrefix: 'Seoul_Slope_deg_SRTM_30m',
  region: seoul,
  scale: 30,
  crs: 'EPSG:4326',
  maxPixels: 1e13
});

// 5-3) 음영기복
Export.image.toDrive({
  image: hillshade.toUint8(),  // 0–255
  description: 'Seoul_Hillshade_SRTM_30m',
  folder: FOLDER,
  fileNamePrefix: 'Seoul_Hillshade_SRTM_30m',
  region: seoul,
  scale: 30,
  crs: 'EPSG:4326',
  maxPixels: 1e13
});

// 5-4) (선택) 스택으로 한 번에 내보내기: elevation / slope_deg / hillshade 3밴드
Export.image.toDrive({
  image: stack.toFloat(),   // hillshade는 float로 올라가도 무방
  description: 'Seoul_DEM_Stack_SRTM_30m',
  folder: FOLDER,
  fileNamePrefix: 'Seoul_DEM_Stack_SRTM_30m',
  region: seoul,
  scale: 30,
  crs: 'EPSG:4326',
  maxPixels: 1e13
});
