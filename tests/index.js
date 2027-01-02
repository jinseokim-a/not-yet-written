// Node 22의 `node --test tests/`는 폴더를 모듈로 열기 때문에 이 파일이 진입점이 된다.
// 테스트 파일을 새로 만들면 여기에 추가한다.
import './core.test.mjs';
import './fixture.test.mjs';
import './genrank.test.mjs';
import './wikimedia.test.mjs';
import './refresh.test.mjs';
import './render.test.mjs';
import './insights.test.mjs';
import './design.test.mjs';
import './meta.test.mjs';
import './stability.test.mjs';
import './links.test.mjs';
import './studio.test.mjs';
import './revisit.test.mjs';
import './client.test.mjs';
