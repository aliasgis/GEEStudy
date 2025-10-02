/***********************
 * SplitPanel + Button + onClick
 ***********************/

// 좌/우 지도 준비
var leftMap  = ui.Map();
var rightMap = ui.Map();
leftMap.setCenter(126.98, 37.57, 11);
rightMap.setCenter(126.98, 37.57, 11);

// 초기 베이스맵
leftMap.setOptions('HYBRID');
rightMap.setOptions('HYBRID');

// 버튼: 클릭 시 베이스맵 토글
var current = 'HYBRID';
var btn = ui.Button({
  label: '베이스맵: HYBRID (클릭해 전환)',
  onClick: function() {
    current = (current === 'HYBRID') ? 'ROADMAP' : 'HYBRID';
    leftMap.setOptions(current);
    rightMap.setOptions(current);
    btn.setLabel('베이스맵: ' + current + ' (클릭해 전환)');
  }
});

// 왼쪽 패널(버튼 + 지도) 구성
var leftPanel = ui.Panel(
  [btn, leftMap],
  ui.Panel.Layout.flow('vertical'),
  {width: '100%'}
);

// SplitPanel 생성 (좌: 버튼+지도, 우: 지도)
var split = ui.SplitPanel(leftPanel, rightMap, 'horizontal', true);

// 화면에 배치
ui.root.widgets().reset([split]);