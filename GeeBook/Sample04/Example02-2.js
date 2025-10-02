/***** 0) 지도/ROI *****/
var roi = ee.Geometry.Rectangle([126.764, 37.385, 127.184, 37.705]); // 서울권 직사각형
Map.centerObject(roi, 10);

// ROI 외곽선
var roiOutline = ee.Image().toByte().paint(roi, 1, 2);
Map.addLayer(roiOutline, {palette:['red']}, 'ROI', true, 0.6);

/***** 1) Sentinel-2 *****/
var S2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');

function maskBySCL(img){
  var scl = img.select('SCL');
  var bad = scl.eq(3).or(scl.eq(8)).or(scl.eq(9)).or(scl.eq(10)).or(scl.eq(11));
  return img.updateMask(bad.not()).divide(10000);
}
function addIdx(img){
  var ndwi  = img.normalizedDifference(['B3','B8']).rename('NDWI');
  var mndwi = img.normalizedDifference(['B3','B11']).rename('MNDWI');
  return img.addBands([ndwi, mndwi]);
}

// 날짜 ±windowDays 합성
function compositeAround(date, windowDays){
  var d0 = ee.Date(date);
  var start = d0.advance(-windowDays, 'day');
  var end   = d0.advance(windowDays + 1, 'day');
  var col = S2.filterBounds(roi).filterDate(start, end)
              .map(maskBySCL).map(addIdx);
  return col.median().clip(roi).set('label', d0.format('YYYY-MM-dd'));
}

/***** 2) 시각화 *****/
var vis = {
  NDWI:  {min:-0.5, max:0.8, palette:['#7f3b08','#f5f5b3','#2b83ba']},
  MNDWI: {min:-0.5, max:0.8, palette:['#000000','#7fffd4','#0000ff']},
  RGB:   {min:0.02, max:0.3, bands:['B4','B3','B2']}
};

/***** 3) UI *****/
var START = ee.Date('2024-01-01');
var END   = ee.Date('2025-12-30');

var dateSlider = ui.DateSlider({
  start: START, end: END, value: START, period: 1,
  style: {stretch: 'horizontal'}
});
var winBox = ui.Textbox({value:'15', style:{width:'80px'}});
var indexSelect = ui.Select({items:['NDWI','MNDWI','RGB'], value:'NDWI'});
var msg = ui.Label('');

var panel = ui.Panel({
  widgets:[
    ui.Label('📅 날짜 선택 → NDWI/MNDWI (합성: ±N일)'),
    ui.Label('날짜'), dateSlider,
    ui.Panel([ui.Label('합성창(±일):'), winBox], ui.Panel.Layout.flow('horizontal')),
    ui.Label('지수'), indexSelect,
    msg
  ],
  style:{position:'top-left', padding:'8px', width:'350px'}
});
Map.add(panel);

/***** 4) 렌더링 *****/
function renderFrom(date){
  // Textbox → int 변환, NaN이면 기본 15
  var val = parseInt(winBox.getValue(), 10);
  var windowDays = (isNaN(val) ? 15 : val);

  var comp = compositeAround(date, windowDays);
  var label = comp.get('label');

  Map.layers().reset();
  Map.addLayer(roiOutline, {palette:['red']}, 'ROI', true, 0.6);

  var band = indexSelect.getValue();
  if (band === 'RGB'){
    Map.addLayer(comp, vis.RGB, 'RGB ' + label.getInfo());
  } else {
    Map.addLayer(comp.select(band), vis[band], band + ' ' + label.getInfo());
  }
}

/***** 5) 이벤트 *****/
dateSlider.onChange(function(rangeOrDate){
  var d = rangeOrDate.start ? rangeOrDate.start() : rangeOrDate;
  renderFrom(d);
});
indexSelect.onChange(function(){
  var d = dateSlider.getValue().start ? dateSlider.getValue().start() : dateSlider.getValue();
  renderFrom(d);
});
winBox.onChange(function(){
  var d = dateSlider.getValue().start ? dateSlider.getValue().start() : dateSlider.getValue();
  renderFrom(d);
});

/***** 6) 초기 *****/
renderFrom(START);


