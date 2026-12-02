import type { ClientError } from './socket';

const TEXT: Record<ClientError, string> = {
  bad_request: '요청을 처리하지 못했어요. 다시 해 주세요',
  invalid_name: '닉네임을 입력해 주세요',
  room_not_found: '그런 방이 없어요. 방 코드를 확인해 주세요',
  room_full: '방이 가득 찼어요 (2명까지)',
  session_expired: '방이 사라졌어요. 새로 만들어 주세요',
  not_in_room: '방에 들어가 있지 않아요',
  not_host: '방장만 할 수 있어요',
  need_two: '두 명이 모여야 시작할 수 있어요',
  game_in_progress: '이미 게임이 진행 중이에요',
  not_choosing: '지금은 숫자를 낼 수 없어요',
  invalid_player: '자리를 찾지 못했어요',
  invalid_number: '1~6 중에서 골라 주세요',
  already_submitted: '이미 제출했어요',
  number_used: '이번 세트에 이미 낸 숫자예요',
  cannot_advance: '지금은 넘어갈 수 없어요',
  timeout: '서버 응답이 없어요. 와이파이 연결을 확인해 주세요',
  offline: '연결이 끊겨 있어요. 잠시 후 다시 해 주세요',
};

export function errorText(code: ClientError): string {
  return TEXT[code] ?? '문제가 생겼어요. 다시 해 주세요';
}
