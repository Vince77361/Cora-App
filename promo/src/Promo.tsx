import { AbsoluteFill, Audio, Sequence, getStaticFiles, staticFile } from 'remotion';
import { FALLBACKS } from './fallbacks';
import { CountUp } from './parts/CountUp';
import { EndCard } from './parts/EndCard';
import { LiveSlot } from './parts/LiveSlot';
import { PhoneFrame } from './parts/PhoneFrame';
import { whipExitTravel } from './parts/phoneGeometry';
import { Subtitle } from './parts/Subtitle';
import { COLORS, COUNT_UP, subtitlePosition } from './parts/layout';
import { CUT_SEGMENTS, RECORDINGS, cutFocus } from './recordings';
import { BEATS, BEAT_FRAMES, beatStart, cutOrdinal, type Beat, type Cut } from './timeline';

// 음악은 public/music.mp3가 있을 때만 깐다. 없으면 무음으로 렌더가 끝나야 촬영·음악 준비 전에도 완성본을 볼 수 있다.
export const musicFile = (available: readonly string[]): string | null =>
  available.includes('music.mp3') ? 'music.mp3' : null;

const CutView = ({ beat, cut, index }: { beat: Beat; cut: Cut; index: number }) => {
  const key = `${beat.index}-${index}`;
  switch (cut.source.kind) {
    case 'app': {
      const segment = CUT_SEGMENTS[key];
      return (
        <>
          <PhoneFrame
            recording={RECORDINGS[cut.source.recording]}
            startSec={segment.startSec}
            focus={cutFocus(key)}
            // 컷 경계마다 휴대폰이 옆으로 휙 빠지고 들어온다. 방향은 컷 번호로 정해 경계마다 번갈아 간다. 자막·끝 화면은 움직이지 않는다.
            whip={whipExitTravel(cutOrdinal(beat.index, index))}
          />
          {beat.index === 7 && index === COUNT_UP.cut ? (
            // 숫자는 휴대폰 밖 흰 자리에서 돈다. 앱 화면 위에는 얹지 않는다.
            <CountUp
              target={COUNT_UP.target}
              x={0}
              y={COUNT_UP.y}
              width={1080}
              align="center"
              fontSize={COUNT_UP.fontSize}
              lineHeight={COUNT_UP.height / COUNT_UP.fontSize}
              durationInFrames={cut.duration}
            />
          ) : null}
        </>
      );
    }
    case 'live': {
      const Fallback = FALLBACKS[cut.source.slot];
      return <LiveSlot slot={cut.source.slot} fallback={<Fallback />} />;
    }
    case 'motion':
      return <EndCard />;
  }
};

export const Promo = () => {
  const music = musicFile(getStaticFiles().map((f) => f.name));
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      {BEATS.map((beat) => (
        <Sequence key={beat.index} from={beatStart(beat.index)} durationInFrames={BEAT_FRAMES} name={`비트 ${beat.index}`}>
          {/* 컷마다 Sequence로 감싸야 PhoneFrame의 움직임 길이가 컷 길이와 같다. */}
          {beat.cuts.map((cut, i) => (
            <Sequence key={i} from={cut.from} durationInFrames={cut.duration} name={`컷 ${beat.index}-${i}`}>
              <CutView beat={beat} cut={cut} index={i} />
            </Sequence>
          ))}
          {/* 자막은 비트 하나 동안 한 번만 그린다. 비트 9는 EndCard가 같은 문구를 이미 그리므로 중복해서 그리지 않는다. */}
          {beat.subtitle !== null && beat.index !== 9 ? (
            <Subtitle text={beat.subtitle} footnote={beat.footnote} position={subtitlePosition(beat.index)} />
          ) : null}
        </Sequence>
      ))}
      {music !== null ? <Audio src={staticFile(music)} /> : null}
    </AbsoluteFill>
  );
};
