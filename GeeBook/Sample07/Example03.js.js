// [1] 대한민국 경계
var roi = ee.FeatureCollection("USDOS/LSIB_SIMPLE/2017")
  .filter(ee.Filter.inList("country_na", ["Korea, South", "Korea, North"]))
  .geometry();
// [2] 미선나무 presence points (geometry 변환 포함)
var raw = ee.FeatureCollection(table);
var presence = raw.map(function(f) {
  var lat = ee.Number(f.get('lat'));
  var lon = ee.Number(f.get('lon'));
  var geom = ee.Geometry.Point([lon, lat]);
  return ee.Feature(geom, {'presence': 1});
});
// [3] absence (background) 포인트 500개 생성
var absence = ee.FeatureCollection.randomPoints({
  region: roi,
  points: 500,
  seed: 42
}).map(function(pt) {
  return pt.set({'presence': 0});  // ← 여기 수정됨
});

// [4] presence + absence 병합
var allPoints = presence.merge(absence);
// [5] 환경변수
// Sentinel-2 컬렉션에서 필요한 밴드만 선택
var bands = ['B2', 'B3', 'B4', 'B8', 'B11', 'B12'];  // Blue, Green, Red, NIR, SWIR1, SWIR2

var s2 = ee.ImageCollection('COPERNICUS/S2_SR')
  .filterBounds(roi)
  .filterDate('2023-06-01', '2023-08-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 10))
  .map(function(image) {
    return image.select(bands).copyProperties(image, ['system:time_start']);
  })
  .median();

var ndvi = s2.normalizedDifference(["B8", "B4"]).rename("NDVI");
var dem = ee.Image("USGS/SRTMGL1_003").clip(roi).rename("elevation");
var env = ndvi.addBands(dem);

// [6] 샘플링
var training = env.sampleRegions({
  collection: allPoints,
  properties: ['presence'],
  scale: 30
});

// [7] Maxent 훈련
var classifier = ee.Classifier.amnhMaxent().train({
  features: training,
  classProperty: "presence",
  inputProperties: ["NDVI", "elevation"]
});

// [8] 예측
var prediction = env.classify(classifier);

// [9] 지도 출력
Map.centerObject(roi, 7);
Map.addLayer(prediction.select(0).clip(roi), {
  min: 0,
  max: 1,
  palette: ['white', 'green']
}, " 미선나무 서식 예측(Maxent)");

Map.addLayer(presence, {color: 'red'}, "Presence Points");
Map.addLayer(absence, {color: 'blue'}, "Background Points");
