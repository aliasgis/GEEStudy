/***** 0) 시점 *****/
var PRE_START='2025-03-01', PRE_END='2025-03-21';
var POST_START='2025-03-26', POST_END='2025-04-10';
// 대안(연기/구름 완화): POST_START='2025-04-11'; POST_END='2025-04-30';

/***** 1) 임계값(USGS) *****/
var TH_NONE=0.10, TH_LOW=0.27, TH_MOD=0.44; // >=0.44: high

/***** 2) 시도(경상북도) 경계: GAUL → GAUL_SIMPLIFIED → GADM → Fallback Box *****/
function getGB_ADM1_FC(){
  var fc1 = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM0_NAME','Republic of Korea'))
    .filter(ee.Filter.or(
      ee.Filter.eq('ADM1_NAME','Gyeongsangbuk-do'),
      ee.Filter.eq('ADM1_NAME','Kyongsangbuk-do'),
      ee.Filter.stringContains('ADM1_NAME','Gyeongsangbuk'),//문자포함
      ee.Filter.stringContains('ADM1_NAME','Kyongsangbuk')
    ));

  var fc2 = ee.FeatureCollection('FAO/GAUL_SIMPLIFIED_500m/2015/level1')
    .filter(ee.Filter.eq('ADM0_NAME','Republic of Korea'))
    .filter(ee.Filter.or(
      ee.Filter.eq('ADM1_NAME','Gyeongsangbuk-do'),
      ee.Filter.stringContains('ADM1_NAME','Gyeongsangbuk'),
      ee.Filter.stringContains('ADM1_NAME','Kyongsangbuk')
    ));

  var fc3 = ee.FeatureCollection('GADM/2018/1')
    .filter(ee.Filter.eq('NAME_0','South Korea'))
    .filter(ee.Filter.or(
      ee.Filter.eq('NAME_1','Gyeongsangbuk-do'),
      ee.Filter.stringContains('NAME_1','Gyeongsangbuk'),
      ee.Filter.stringContains('NAME_1','North Gyeongsang')
    ))
    .map(function(f){ return f.set({'ADM0_NAME':f.get('NAME_0'),'ADM1_NAME':f.get('NAME_1')}); });

  var fc = ee.FeatureCollection(ee.Algorithms.If(fc1.size().gt(0), fc1,
            ee.Algorithms.If(fc2.size().gt(0), fc2, fc3)));
  return fc;
}
var adm1FC = getGB_ADM1_FC();
print('ADM1 candidate count:', adm1FC.size());

// 비었을 때 시각화/클립용 박스(경북 대략 영역)
var fallbackBox = ee.Geometry.Rectangle([127.5, 35.5, 129.9, 37.7]);
// 경계 지오메트리(비면 박스 사용)
var adm1Geom = ee.Geometry(ee.Algorithms.If(adm1FC.size().gt(0), adm1FC.geometry(), fallbackBox));
Map.centerObject(adm1Geom, 8);
Map.addLayer(adm1FC.style({color:'white', fillColor:'00000000', width:1}), {}, '경상북도(시도) 경계');

/***** 3) Sentinel-2 전처리 *****/
function maskS2srSCL(img){
  var scl = img.select('SCL');
  var mask = scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10)).and(scl.neq(11));
  return img.updateMask(mask).copyProperties(img, img.propertyNames());
}
function s2Composite(start,end,roi){
  return ee.ImageCollection('COPERNICUS/S2_SR')
    .filterBounds(roi)
    .filterDate(start,end)
    .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE',60))
    .map(maskS2srSCL)
    .select(['B8','B12','SCL'])
    .median()
    .clip(roi);
}

/***** 4) dNBR *****/
function getNBR(img){ return img.normalizedDifference(['B8','B12']).rename('NBR'); }
var pre  = s2Composite(PRE_START, PRE_END, adm1Geom);
var post = s2Composite(POST_START, POST_END, adm1Geom);
var dNBR = getNBR(pre).subtract(getNBR(post)).rename('dNBR');

/***** 5) 등급 라스터(0~3) *****/
var sev = dNBR.lt(TH_NONE).multiply(0)
  .where(dNBR.gte(TH_NONE).and(dNBR.lt(TH_LOW)),1)
  .where(dNBR.gte(TH_LOW).and(dNBR.lt(TH_MOD)),2)
  .where(dNBR.gte(TH_MOD),3)
  .rename('sev');
var areaHa = ee.Image.pixelArea().divide(10000).rename('areaHa');

/***** 6) 시도 전체 등급별 면적(ha) – reduceRegion *****/
var groupedDict = ee.Dictionary( ee.Image.cat(areaHa, sev).reduceRegion({
  reducer: ee.Reducer.sum().group({groupField:1, groupName:'sev'}),
  geometry: adm1Geom,
  scale: 20,
  tileScale: 2,
  maxPixels: 1e13
}));

// groups 안전 추출(키 존재 확인)
var groups = ee.List( ee.Algorithms.If(
  groupedDict.contains('groups'),
  groupedDict.get('groups'),
  ee.List([])
));

var acc0 = ee.Dictionary({area_0:0, area_1:0, area_2:0, area_3:0});
var classDict = ee.Dictionary(groups.iterate(function(g, acc){
  g = ee.Dictionary(g); acc = ee.Dictionary(acc);
  var key = ee.String('area_').cat(ee.Number(g.get('sev')).format());
  return acc.set(key, ee.Number(acc.get(key,0)).add(ee.Number(g.get('sum'))));
}, acc0));

var outDict = classDict
  .set('ha_none', classDict.get('area_0'))
  .set('ha_low',  classDict.get('area_1'))
  .set('ha_mod',  classDict.get('area_2'))
  .set('ha_high', classDict.get('area_3'));

var haTotal = ee.Number(outDict.get('ha_low',0))
  .add(ee.Number(outDict.get('ha_mod',0)))
  .add(ee.Number(outDict.get('ha_high',0)));

var outFeat = ee.Feature(null, outDict)
  .set('ha_burned_total', haTotal)
  .set('ADM0_NAME', 'Republic of Korea')
  .set('ADM1_NAME', 'Gyeongsangbuk-do');
var outTable = ee.FeatureCollection([outFeat])
  .select(['ADM0_NAME','ADM1_NAME','ha_none','ha_low','ha_mod','ha_high','ha_burned_total']);

print('경상북도(시도) 산불 피해 면적(ha)', outTable);

/***** 7) 시각화 & 내보내기 *****/
var dNBRviz = {min:-0.5, max:1.0, palette:['white','yellow','orange','red','black']};
Map.addLayer(dNBR.clip(adm1Geom), dNBRviz, 'dNBR(경북 2025 전후)');

var sevPalette = ['#d9d9d9','#fff2a8','#ffb36b','#d24c4c'];
Map.addLayer(sev.clip(adm1Geom).visualize({min:0, max:3, palette:sevPalette}), {}, '피해등급(0~3)');

/***** [범례(UI)] dNBR + 피해등급 *****/

// 패널(왼쪽 아래)
var legend = ui.Panel({
  style: {position: 'bottom-left', padding: '8px', backgroundColor: 'rgba(255,255,255,0.9)'}
});
legend.add(ui.Label('범례 (Legend)', {fontWeight: 'bold', fontSize: '14px', margin: '0 0 6px 0'}));

// ---- dNBR 연속형 범례 ----
legend.add(ui.Label('dNBR(피해 지수)', {fontWeight: 'bold', margin: '4px 0 2px 0'}));

var colorBar = ui.Thumbnail({
  image: ee.Image.pixelLonLat().select(0), // 0~1 그라디언트
  params: {
    bbox: [0, 0, 1, 0.1],
    dimensions: '200x12',
    min: dNBRviz.min, max: dNBRviz.max,
    palette: dNBRviz.palette
  },
  style: {stretch: 'horizontal', margin: '4px 0'}
});

// min–mid–max 라벨
var minLabel = ui.Label(dNBRviz.min.toFixed(2), {margin: '0 0 0 0', textAlign: 'left', stretch: 'horizontal'});
var midLabel = ui.Label(((dNBRviz.min + dNBRviz.max) / 2).toFixed(2), {textAlign: 'center', stretch: 'horizontal'});
var maxLabel = ui.Label(dNBRviz.max.toFixed(2), {textAlign: 'right', stretch: 'horizontal'});
var rangePanel = ui.Panel([minLabel, midLabel, maxLabel], ui.Panel.Layout.flow('horizontal'), {margin: '0 0 6px 0'});

legend.add(colorBar);
legend.add(rangePanel);

// ---- 피해등급(범주형) 범례 ----
legend.add(ui.Label('피해등급(0–3)', {fontWeight: 'bold', margin: '6px 0 2px 0'}));

var sevNames = ['없음(0)', '경미(1)', '중간(2)', '고도(3)'];
for (var i = 0; i < sevNames.length; i++) {
  var colorBox = ui.Label('', {
    backgroundColor: sevPalette[i],
    padding: '8px',
    margin: '0 6px 4px 0',
    border: '1px solid #999'
  });
  var desc = ui.Label(sevNames[i], {margin: '0 0 4px 0'});
  var row = ui.Panel([colorBox, desc], ui.Panel.Layout.flow('horizontal'));
  legend.add(row);
}

// 지도에 패널 추가
ui.root.add(legend);

Export.table.toDrive({
  collection: outTable,
  description: 'GB_2025wildfire_dNBR_by_ADM1',
  fileFormat: 'CSV'
});
Export.image.toDrive({
  image: dNBR.clip(adm1Geom),
  description: 'GB_2025wildfire_dNBR_ADM1',
  region: adm1Geom,
  scale: 20,
  maxPixels: 1e13
});
