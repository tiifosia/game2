// 맥북의 같은 와이파이용(LAN) 주소 찾기와 터미널 안내 출력

import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';

// 가상 네트워크(도커, VPN, 에어드롭 등)는 폰에서 접속할 수 없으니 뒤로 미룬다
const VIRTUAL = /^(docker|br-|veth|vmnet|vboxnet|utun|awdl|llw|bridge|tun|tap|zt|tailscale|lo)/i;
const PREFERRED = /^(en0|en1|wlan|wl|wi-?fi|eth|en)/i;

function isPrivate(ip: string) {
  return /^192\.168\./.test(ip) || /^10\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
}

/** 폰에서 접속할 만한 IPv4 주소들. 가장 그럴듯한 것이 먼저 */
export function lanAddresses(): string[] {
  const found: { ip: string; score: number }[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const info of list ?? []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue; // 자동 할당(연결 안 됨)
      let score = 0;
      if (isPrivate(info.address)) score += 4;
      if (info.address.startsWith('192.168.')) score += 1;
      if (PREFERRED.test(name)) score += 2;
      if (VIRTUAL.test(name)) score -= 6;
      found.push({ ip: info.address, score });
    }
  }
  return found.sort((a, b) => b.score - a.score).map((f) => f.ip);
}

export async function printBanner(port: number, mode: 'dev' | 'prod') {
  const ips = lanAddresses();
  const main = ips[0] ? `http://${ips[0]}:${port}` : null;
  const lines: string[] = [];
  lines.push('');
  lines.push(`  한 끗 차이 서버가 켜졌어요 (${mode === 'dev' ? '개발 모드' : '실행 모드'})`);
  lines.push('');
  if (main) {
    lines.push(`  폰에서 접속   ${main}`);
    for (const ip of ips.slice(1, 3)) lines.push(`  (안 되면)     http://${ip}:${port}`);
  } else {
    lines.push('  와이파이 주소를 찾지 못했어요. 맥북이 와이파이에 연결되어 있는지 확인해 주세요.');
  }
  lines.push(`  관전 화면     http://localhost:${port}/host  (맥북 브라우저)`);
  lines.push('');
  console.log(lines.join('\n'));
  if (main) {
    const qr = await QRCode.toString(main, { type: 'terminal', small: true });
    console.log(qr.replace(/^/gm, '  '));
    console.log('  같은 와이파이에 연결된 폰 카메라로 위 QR을 찍으면 바로 열려요.\n');
  }
}
