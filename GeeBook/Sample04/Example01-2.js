/*********************************************************
 * NDVI & EVI 비교 (2025-06-01 ~ 2025-08-01 포함)
 * - Sentinel-2 L2A, Landsat 8/9 L2
 * - ES5 문법
 **********************************************************/

// 0) ROI
var roi = ee.Geometry.Point([126.98, 37.57]).buffer(5000);

// 1) 기간(EE는 끝일 미포함이므로 8/2로 설정해 8/1 포함)
var START = '2025-06-01';
var END   = '2025-08-02';

// 2) 공통 유틸
function rescaleS2toReflectance(img){
  // S2 L2A: DN = reflectance*10000
  return img.select(['B2','B4','B8']) // Blue, Red, NIR
            .divide(10000)
            .rename(['blue','red','nir'])
            .copyProperties(img, img.propertyNames());
}
function rescaleL2toReflectance(img){
  // Landsat L2 SR: reflectance = DN*0.0000275 - 0.2
  return img.select(['SR_B2','SR_B4','SR_B5'])
            .multiply(0.0000275).add(-0.2).clamp(0,1)
            .rename(['blue','red','nir'])
            .copyProperties(img, img.propertyNames());
}
function EVI(refl){ // refl: bands = blue, red, nir (0–1)
  var nir = refl.select('nir'), red = refl.select('red'), blue = refl.select('blue');
  var G=2.5, C1=6.0, C2=7.5, L=1.0;
  return nir.subtract(red)
            .multiply(G)
            .divide(nir.add(red.multiply(C1)).subtract(blue.multiply(C2)).add(L))
            .rename('EVI');
}
function EVI2(refl){
  var nir = refl.select('nir'), red = refl.select('red');
  return nir.subtract(red)
            .multiply(2.5)
            .divide(nir.add(red.multiply(2.4)).add(1))
            .rename('EVI2');
}
function NDVI(refl){
  return refl.normalizedDifference(['nir','red']).rename('NDVI');
}

// 3) 마스킹
function maskS2(img){
  var scl = img.select('SCL');
  var ok = scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10)); // shadow/cloud/cirrus/snow
  return img.updateMask(ok);
}
function maskL8L9(img){
  var qa = img.select('QA_PIXEL');
  var ok = qa.bitwiseAnd(1<<1).eq(0)   // dilated cloud
    .and(qa.bitwiseAnd(1<<2).eq(0))    // cirrus
    .and(qa.bitwiseAnd(1<<3).eq(0))    // cloud
    .and(qa.bitwiseAnd(1<<4).eq(0));   // shadow
  return img.updateMask(ok);
}

// 4) Sentinel-2
var s2col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(roi).filterDate(START, END)
  .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', 40))
  .map(maskS2)
  .map(rescaleS2toReflectance)
  .map(function(refl){
    return refl.addBands(NDVI(refl)).addBands(EVI(refl)).addBands(EVI2(refl));
  });

var s2NDVI = s2col.select('NDVI').median().clip(roi);
var s2EVI  = s2col.select('EVI').median().clip(roi);

// 5) Landsat 8/9
var l8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2');
var l9 = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2');
var lscol = l8.merge(l9)
  .filterBounds(roi).filterDate(START, END)
  .filter(ee.Filter.lte('CLOUD_COVER', 40))
  .map(maskL8L9)
  .map(rescaleL2toReflectance)
  .map(function(refl){
    return refl.addBands(NDVI(refl)).addBands(EVI(refl)).addBands(EVI2(refl));
  });

var lsNDVI = lscol.select('NDVI').median().clip(roi);
var lsEVI  = lscol.select('EVI').median().clip(roi);

// 6) 지도 표시
Map.setOptions('HYBRID');
Map.centerObject(roi, 12);
var palNDVI = ['#d73027','#fdae61','#ffffbf','#a6d96a','#1a9850']; // 저→고
var palEVI  = ['#a50026','#fdae61','#ffffbf','#abdda4','#1a9641'];

Map.addLayer(s2NDVI, {min:0, max:0.9, palette: palNDVI}, 'S2 NDVI (median)');
Map.addLayer(s2EVI,  {min:0, max:0.8, palette: palEVI},  'S2 EVI (median)');
Map.addLayer(lsNDVI, {min:0, max:0.9, palette: palNDVI}, 'L8/9 NDVI (median)');
Map.addLayer(lsEVI,  {min:0, max:0.8, palette: palEVI},  'L8/9 EVI (median)');

// 7) (선택) ROI 평균 시계열
print(ui.Chart.image.series({imageCollection: s2col.select('NDVI'), region: roi, reducer: ee.Reducer.mean(), scale: 20})
  .setOptions({title:'S2 NDVI mean', vAxis:{title:'NDVI'}}));
print(ui.Chart.image.series({imageCollection: s2col.select('EVI'), region: roi, reducer: ee.Reducer.mean(), scale: 20})
  .setOptions({title:'S2 EVI mean', vAxis:{title:'EVI'}}));
print(ui.Chart.image.series({imageCollection: lscol.select('NDVI'), region: roi, reducer: ee.Reducer.mean(), scale: 30})
  .setOptions({title:'L8/9 NDVI mean', vAxis:{title:'NDVI'}}));
print(ui.Chart.image.series({imageCollection: lscol.select('EVI'), region: roi, reducer: ee.Reducer.mean(), scale: 30})
  .setOptions({title:'L8/9 EVI mean', vAxis:{title:'EVI'}}));
