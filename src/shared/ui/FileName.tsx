// 긴 파일 이름을 한 줄로 보여 준다. 줄일 때는 앞부분만 말줄임표로 줄이고, 끝 부분은 항상 보인다.
// 체크포인트 샤드(model-00001-of-00004.safetensors)처럼 끝에서만 갈리는 이름을 구분할 수 있게 한다.
// 글자를 잘라 내지 않고 화면에서만 줄이므로 스크린 리더 · 찾기 · 복사는 전체 이름을 쓴다.
import { splitFileName } from '@/shared/lib/fileName';

export function FileName({ name, title }: { name: string; title?: string }) {
  const [head, tail] = splitFileName(name);
  // 끝 부분 앞에 공백이 들어가면 그대로 보이므로 붙여 쓴다.
  return <span className="filename" title={title ?? name}>{head && <span>{head}</span>}{tail}</span>;
}
