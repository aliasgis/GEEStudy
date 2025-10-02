/*********************************************************
 * 버퍼 ROI 검색 UI
 * - 입력: 경도/위도/반경/기간/구름%
 * - 영상종류 선택: Sentinel-2 / Landsat 8·9 / MODIS
 * - 합성 방식: median / first
 * - 배경맵 옵션: ROADMAP / SATELLITE / HYBRID / TERRAIN
 **********************************************************/

// 지도 기본
Map.setOptions('HYBRID');
Map.setCenter(126.98, 37.57, 11);

// ---------- UI ----------
var panel = ui.Panel([], ui.Panel.Layout.flow('vertical'), {
  width: '380px', padding: '10px', backgroundColor: 'white', position: 'top-left'
});
panel.add(ui.Label('버퍼 ROI 영상 검색', {fontWeight:'bold', fontSize:'14px'}));

// 위치/반경/기간/구름
var lonTb   = ui.Textbox({placeholder:'경도(lon)', value:'126.98'});
var latTb   = ui.Textbox({placeholder:'위도(lat)', value:'37.57'});
var radTb   = ui.Textbox({placeholder:'반경(m)',   value:'5000'});
var startTb = ui.Textbox({placeholder:'시작일 YYYY-MM-DD', value:'2025-06-01'});
var endTb   = ui.Textbox({placeholder:'종료일 YYYY-MM-DD', value:'2025-06-30'});

var cloudSl = ui.Slider({min:0, max:100, value:20, step:1});
var cloudLb = ui.Label('구름 허용치(%) : 20');
cloudSl.onChange(function(v){ cloudLb.setValue('구름 허용치(%) : ' + v); });

// 배경맵 선택
var baseSel = ui.Select({
  items: ['HYBRID','ROADMAP','SATELLITE','TERRAIN'],
  value: 'HYBRID',
  onChange: function(v){ Map.setOptions(v); }
});

// 합성 방식 선택
var modeSel = ui.Select({
  items: [
    {label:'중위수 합성 (median)', value:'median'},
    {label:'최상위 1장 (first)',   value:'first'}
  ],
  value: 'median'
});

// 영상종류 선택(체크박스)
var chkS2  = ui.Checkbox({label:'Sentinel-2',     value:true});
var chkLS  = ui.Checkbox({label:'Landsat 8/9',    value:true});
var chkMOD = ui.Checkbox({label:'MODIS MOD09A1',  value:false});

// 버튼/메시지
var useCenterBtn = ui.Button('지도 중심 좌표 가져오기', function () {
  // Map.getCenter() → ee.Geometry.Point
  Map.getCenter().coordinates().evaluate(function (xy) {
    if (!xy) {
      print('중심 좌표를 가져오지 못했습니다.');
      return;
    }
    // xy = [lon, lat]
    lonTb.setValue(xy[0].toFixed(6));
    latTb.setValue(xy[1].toFixed(6));
  });
});

var runBtn = ui.Button({label:'검색/표시', style:{stretch:'horizontal'}});
var msg = ui.Label('', {color:'gray'});

// 패널 구성
panel.add(ui.Label('경/위도/반경(m)'));
panel.add(lonTb); panel.add(latTb); panel.add(radTb);
panel.add(ui.Label('기간(YYYY-MM-DD)')); panel.add(startTb); panel.add(endTb);
panel.add(cloudLb); panel.add(cloudSl);
panel.add(ui.Label('합성 방식')); panel.add(modeSel);
panel.add(ui.Label('영상종류')); panel.add(chkS2); panel.add(chkLS); panel.add(chkMOD);
panel.add(ui.Label('배경맵')); panel.add(baseSel);
panel.add(useCenterBtn);
panel.add(runBtn);
panel.add(msg);
ui.root.add(panel);

// ---------- 보조 함수 ----------
function toLandsatReflectance(img){
  // SR_B* → 반사율(0~1)
  return img.select(['SR_B4','SR_B3','SR_B2'])           // R,G,B
            .multiply(0.0000275).add(-0.2).clamp(0,1)
            .copyProperties(img, img.propertyNames());
}

// ---------- 실행 ----------
function run(){
  var lon = parseFloat(lonTb.getValue());
  var lat = parseFloat(latTb.getValue());
  var rad = parseInt(radTb.getValue(), 10);
  var start = String(startTb.getValue());
  var end   = String(endTb.getValue());
  var cloud = Math.round(cloudSl.getValue());
  var mode  = String(modeSel.getValue()); // 'median' | 'first'
  var useS2 = chkS2.getValue(), useLS = chkLS.getValue(), useMOD = chkMOD.getValue();

  if (isNaN(lon) || isNaN(lat) || isNaN(rad) || !start || !end) {
    msg.setValue('⚠️ 입력값을 확인하세요. (lon/lat/radius/date)');
    return;
  }
  if (!useS2 && !useLS && !useMOD) {
    msg.setValue('⚠️ 최소 한 가지 영상종류를 선택하세요.');
    return;
  }

  msg.setValue('검색 중…');
  Map.layers().reset();

  // ROI: 점 → 버퍼
  var center = ee.Geometry.Point([lon, lat]);
  var roi = center.buffer(rad);
  Map.addLayer(roi, {color:'yellow'}, 'ROI buffer');
  Map.centerObject(roi, 12);

  // ---- Sentinel-2 ----
  if (useS2) {
    var s2Base = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
      .filterBounds(roi).filterDate(start, end)
      .filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', cloud));

    var s2Img = (mode === 'median')
      ? s2Base.median().select(['B4','B3','B2']).clip(roi)
      : ee.Image(s2Base.sort('CLOUDY_PIXEL_PERCENTAGE').first())
          .select(['B4','B3','B2']).clip(roi);

    Map.addLayer(s2Img, {min:0, max:3000}, 'S2 RGB (' + mode + ')');
    s2Base.size().evaluate(function(n){ print('S2 후보 수:', n); });
  }

/************** Landsat 8/9 (안전한 first/median 처리) **************/
var l8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2');
var l9 = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2');
var lsBase = l8.merge(l9)
  .filterBounds(roi)
  .filterDate(start, end)
  .filter(ee.Filter.lte('CLOUD_COVER', cloud));

// 반사율 스케일 함수(반드시 ee.Image 반환)
function toLandsatReflectance(img){
  return img.select(['SR_B4','SR_B3','SR_B2'])           // R, G, B
            .multiply(0.0000275).add(-0.2).clamp(0, 1)  // 0–1
            .copyProperties(img, img.propertyNames());
}

// 빈 컬렉션일 때 사용할 "비어 있는 RGB 더미" (3밴드, 전부 마스크)
var emptyRGB = ee.Image.constant([0,0,0])
  .rename(['SR_B4','SR_B3','SR_B2'])
  .selfMask(); // 모든 픽셀 마스크 → 지도에 표시되지 않음

var lsImg = ee.Image(ee.Algorithms.If(
  lsBase.size().gt(0),
  // 비어 있지 않으면: median 또는 first
  (mode === 'median')
    ? toLandsatReflectance(lsBase.median())
    : toLandsatReflectance(lsBase.sort('CLOUD_COVER').first()),
  // 비어 있으면: 더미 이미지 반환
  emptyRGB
)).clip(roi);

// 레이어 추가
Map.addLayer(lsImg, {min:0, max:0.3}, 'Landsat 8/9 RGB (' + mode + ')');

// 콘솔에 안내 (비어 있으면 메시지 출력)
lsBase.size().evaluate(function(n){
  print('Landsat 후보 수:', n);
  if (n === 0) print('Landsat: 조건에 맞는 장면이 없습니다. 기간/반경/구름 조건을 조정하세요.');
});


  // ---- MODIS (MOD09A1, 8-day SR) ----
  if (useMOD) {
    var modBase = ee.ImageCollection('MODIS/061/MOD09A1')
      .filterBounds(roi).filterDate(start, end);

    var modImg = (mode === 'median')
      ? modBase.median()
          .select(['sur_refl_b01','sur_refl_b04','sur_refl_b03'])
          .multiply(0.0001).clip(roi)
      : ee.Image(modBase.sort('system:time_start', false).first()) // 최신 1장
          .select(['sur_refl_b01','sur_refl_b04','sur_refl_b03'])
          .multiply(0.0001).clip(roi);

    Map.addLayer(modImg, {min:0.02, max:0.3}, 'MODIS RGB (' + mode + ')');
    modBase.size().evaluate(function(n){ print('MODIS 후보 수:', n); });
  }

  msg.setValue('완료: 지도와 콘솔을 확인하세요.');
}

// 버튼 클릭시 실행
runBtn.onClick(run);

runBtn.onClick(run);