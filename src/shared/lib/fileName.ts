// 파일 이름을 '줄여도 되는 앞부분'과 '항상 보일 끝 부분'으로 나눈다 (FileName).
// Hugging Face 샤드 이름의 "00001-of-00004.safetensors"(26자)가 통째로 남는 길이.
const TAIL = 26;

export function splitFileName(name: string): [head: string, tail: string] {
  if (name.length <= TAIL) return ['', name];
  const dot = name.lastIndexOf('.');
  // 확장자가 끝 TAIL자보다 길면 확장자 전체를 끝에 둔다.
  const cut = dot > 0 ? Math.min(dot, name.length - TAIL) : name.length - TAIL;
  return [name.slice(0, cut), name.slice(cut)];
}
