// nosleep.js가 들고 있는 소리 없는 아주 작은 영상 (webm, mp4 data URI)
declare module 'nosleep.js/src/media.js' {
  const media: { webm: string; mp4: string };
  export default media;
}
