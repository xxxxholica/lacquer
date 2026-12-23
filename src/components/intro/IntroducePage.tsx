"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import "./introduce.css";

interface DemoVideoFigureProps {
  baseName: "lineage" | "share";
  ariaLabel: string;
  controlLabel: string;
  preload: "auto" | "metadata";
}

function DemoVideoFigure({
  baseName,
  ariaLabel,
  controlLabel,
  preload,
}: DemoVideoFigureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const userPausedRef = useRef(false);
  const [paused, setPaused] = useState(false);

  const tryPlay = useCallback((video: HTMLVideoElement) => {
    void video.play().catch(() => {
      setPaused(video.paused);
    });
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const reducedMotionQuery = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    );

    const applyReducedMotion = (prefersReduced: boolean) => {
      if (prefersReduced) {
        video.removeAttribute("autoplay");
        video.pause();
        setPaused(true);
      } else if (!userPausedRef.current) {
        tryPlay(video);
      }
    };

    const handlePlay = () => setPaused(false);
    const handlePause = () => setPaused(true);

    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);

    applyReducedMotion(reducedMotionQuery?.matches ?? false);

    const onReducedChange = (ev: MediaQueryListEvent) => {
      applyReducedMotion(ev.matches);
    };
    reducedMotionQuery?.addEventListener("change", onReducedChange);

    return () => {
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("pause", handlePause);
      reducedMotionQuery?.removeEventListener("change", onReducedChange);
    };
  }, [tryPlay]);

  const handleTogglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      userPausedRef.current = false;
      tryPlay(video);
    } else {
      userPausedRef.current = true;
      video.pause();
      setPaused(true);
    }
  };

  const actionLabel = paused ? "再生" : "一時停止";

  return (
    <figure className="lacquer-demo-figure">
      <div className="lacquer-demo-stage">
        <video
          ref={videoRef}
          className="lacquer-demo-video"
          autoPlay
          muted
          loop
          playsInline
          preload={preload}
          width={960}
          height={540}
          poster={`/introduce/${baseName}-poster.webp`}
          aria-label={ariaLabel}
        >
          <source src={`/introduce/${baseName}.webm`} type="video/webm" />
          <source src={`/introduce/${baseName}.mp4`} type="video/mp4" />
        </video>
      </div>
      <div className="lacquer-demo-controls">
        <button
          type="button"
          className="lacquer-demo-playback-btn"
          data-state={paused ? "paused" : "playing"}
          aria-label={`${controlLabel}を${actionLabel}`}
          onClick={handleTogglePlayback}
        >
          <span className="lacquer-demo-playback-icon" aria-hidden="true" />
          <span>{actionLabel}</span>
        </button>
      </div>
    </figure>
  );
}

function GitHubIcon({ size }: { size: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.64 3.01 8.58 7.18 9.97.53.1.72-.23.72-.51 0-.25-.01-.91-.01-1.79-2.92.63-3.54-1.41-3.54-1.41-.48-1.21-1.17-1.53-1.17-1.53-.95-.65.07-.64.07-.64 1.05.07 1.61 1.08 1.61 1.08.94 1.61 2.46 1.14 3.06.87.1-.68.37-1.14.67-1.4-2.33-.27-4.78-1.17-4.78-5.19 0-1.15.41-2.09 1.08-2.82-.11-.27-.47-1.34.1-2.79 0 0 .88-.28 2.89 1.08a10.05 10.05 0 0 1 5.26 0c2.01-1.36 2.89-1.08 2.89-1.08.57 1.45.21 2.52.1 2.79.67.73 1.08 1.67 1.08 2.82 0 4.03-2.46 4.92-4.8 5.18.38.33.71.97.71 1.96 0 1.41-.01 2.55-.01 2.9 0 .28.19.62.73.51A10.502 10.502 0 0 0 22.5 12c0-5.8-4.7-10.5-10.5-10.5Z" />
    </svg>
  );
}

export function IntroducePage() {
  return (
    <div className="lacquer-intro">
      <div className="lacquer-intro-page">
        <header className="lacquer-intro-hero">
          <div className="lacquer-intro-brand">
            <h1 className="lacquer-intro-title">LACQUER</h1>
            <p className="lacquer-intro-subtitle">
              曲だけでなく、辿ってきた過程ごと共有する。
            </p>
          </div>

          <div className="lacquer-intro-hero-actions">
            <div className="lacquer-intro-cta-group">
              <Link className="lacquer-intro-cta" href="/shelf">
                棚をひらく
              </Link>
              <a
                className="lacquer-intro-cta lacquer-intro-cta-secondary"
                href="https://github.com/xxxxholica/lacquer"
                target="_blank"
                rel="noopener noreferrer"
              >
                <GitHubIcon size={16} />
                <span>GitHub</span>
              </a>
            </div>
            <span className="lacquer-intro-meta-note">
              登録不要・ブラウザ完結
            </span>
          </div>
        </header>

        <main className="lacquer-intro-main">
          <section className="lacquer-intro-feature">
            <div className="lacquer-intro-feature-head">
              <span className="lacquer-intro-feature-num" aria-hidden="true">
                01
              </span>
              <div>
                <h2 className="lacquer-intro-heading">
                  音の道すじを、一枚の系譜に並べる
                </h2>
                <p className="lacquer-intro-body">
                  ジャンル名では伝わらない音の繋がりを、ルーツ曲からの分岐と流れで整理できます。1枚12曲、最大3枚組で36曲まで収められ、テーマや年代ごとにディスクを分けて組めます。
                </p>
              </div>
            </div>

            <DemoVideoFigure
              baseName="lineage"
              preload="auto"
              controlLabel="系譜マップとディスク切り替えのデモ"
              ariaLabel="方眼グリッド上の系譜マップで曲を順に辿り、矢印ハイライトと右側の曲情報・ノートが連動しながらDISC 1とDISC 2を切り替えるデモ動画"
            />
          </section>

          <section className="lacquer-intro-feature">
            <div className="lacquer-intro-feature-head">
              <span className="lacquer-intro-feature-num" aria-hidden="true">
                02
              </span>
              <div>
                <h2 className="lacquer-intro-heading">
                  出会いと惹かれた文脈を、曲に添える
                </h2>
                <p className="lacquer-intro-body">
                  言葉にしにくい好みも、出会い・シーン・惹かれた点の3項目から選ぶだけで気負わず残せます。自由入力にも対応し、iTunes
                  の30秒試聴と YouTube で1曲ずつ向き合って聴けます。
                </p>
              </div>
            </div>

            <figure className="lacquer-demo-figure">
              <div className="lacquer-demo-stage">
                <picture>
                  <source type="image/webp" srcSet="/introduce/note.webp" />
                  <img
                    className="lacquer-demo-image"
                    src="/introduce/note.png"
                    alt="系譜マップから選んだ曲に対して、出会い・シーン・惹かれた点の3項目穴埋めノートと候補チップ・自由入力欄を開き、再生プレイヤーと並べて編集している画面"
                    width={1280}
                    height={720}
                    loading="lazy"
                    decoding="async"
                  />
                </picture>
              </div>
            </figure>
          </section>

          <section className="lacquer-intro-feature">
            <div className="lacquer-intro-feature-head">
              <span className="lacquer-intro-feature-num" aria-hidden="true">
                03
              </span>
              <div>
                <h2 className="lacquer-intro-heading">
                  誰かの軌跡を棚に並べ、自分のCDへ引き継ぐ
                </h2>
                <p className="lacquer-intro-body">
                  作ったCDと集めたCDをジュエルケースの棚で管理できます。サンプル盤や届いた共有盤は、そのまま棚に保存したり、自分のCDとしてコピーして編み直したりできます。
                </p>
              </div>
            </div>

            <figure className="lacquer-demo-figure">
              <div className="lacquer-demo-stage">
                <picture>
                  <source type="image/webp" srcSet="/introduce/shelf.webp" />
                  <img
                    className="lacquer-demo-image"
                    src="/introduce/shelf.png"
                    alt="作成したCD（CREATED）と保存・キュレーションされたCD（SAVED）が色違いのジュエルケースとして棚に並ぶ画面"
                    width={1280}
                    height={720}
                    loading="lazy"
                    decoding="async"
                  />
                </picture>
              </div>
            </figure>
          </section>

          <section className="lacquer-intro-feature">
            <div className="lacquer-intro-feature-head">
              <span className="lacquer-intro-feature-num" aria-hidden="true">
                04
              </span>
              <div>
                <h2 className="lacquer-intro-heading">
                  <span className="inline-block">装丁ごと3Dケースに。</span>{" "}
                  <span className="inline-block">
                    URLでもPNGカードでも渡せる
                  </span>
                </h2>
                <p className="lacquer-intro-body">
                  ケースの色やカバーの装丁を自由に選び、3Dケースの画面からそのまま共有できます。短縮URLでの共有に加え、QRコード入りのPNGカードとして書き出して渡すこともできます。
                </p>
              </div>
            </div>

            <DemoVideoFigure
              baseName="share"
              preload="metadata"
              controlLabel="3D CDケースとQRコード共有のデモ"
              ariaLabel="朱色の3D CDジュエルケースが帯付きジャケット面から側面・裏面の共有QRコード面へと360度回転する共有画面のデモ動画"
            />
          </section>

          <section className="lacquer-intro-feature">
            <div className="lacquer-intro-feature-head">
              <span className="lacquer-intro-feature-num" aria-hidden="true">
                05
              </span>
              <div>
                <h2 className="lacquer-intro-heading">
                  <span className="inline-block">保守を最小限に。</span>{" "}
                  <span className="inline-block">サーバーは短縮URLだけ</span>
                </h2>
                <p className="lacquer-intro-body">
                  CDのデータや棚はブラウザ内に保存し、楽曲取得も端末から直接行います。サーバーが関わるのは90日で失効する短縮URLの発行と転送だけで、PNG原本なら無期限に残せます。
                </p>
              </div>
            </div>

            <figure className="lacquer-demo-figure">
              <div className="lacquer-demo-stage lacquer-arch-stage">
                <div className="lacquer-arch-grid" aria-hidden="true">
                  {/* Left: Browser-first core */}
                  <div className="lacquer-arch-browser">
                    <div className="lacquer-arch-head lacquer-arch-head-dark">
                      <span className="lacquer-arch-tag">BROWSER</span>
                      <span className="lacquer-arch-subtag">端末内で完結</span>
                    </div>
                    <div className="lacquer-arch-body">
                      <div className="lacquer-arch-item">
                        <span className="lacquer-arch-item-key">保存</span>
                        <span className="lacquer-arch-item-val">
                          CD編集と棚の管理
                        </span>
                      </div>
                      <div className="lacquer-arch-item">
                        <span className="lacquer-arch-item-key">取得</span>
                        <span className="lacquer-arch-item-val">
                          楽曲検索と試聴再生
                        </span>
                      </div>
                      <div className="lacquer-arch-item">
                        <span className="lacquer-arch-item-key">復元</span>
                        <span className="lacquer-arch-item-val">
                          PNGドロップで読込
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Center: Orthogonal branching arrows matching lacquer lineage */}
                  <svg
                    className="lacquer-arch-arrows"
                    viewBox="0 0 88 260"
                    fill="none"
                    preserveAspectRatio="none"
                    focusable="false"
                  >
                    {/* Upper branch: Browser -> Shortener (dashed, minimal/temporary) */}
                    <path
                      d="M 4 114 H 42 V 62 H 80"
                      stroke="#525252"
                      strokeWidth="1.75"
                      strokeDasharray="4 3"
                    />
                    <path
                      d="M 74 57 L 82 62 L 74 67"
                      stroke="#525252"
                      strokeWidth="1.75"
                      strokeLinejoin="miter"
                    />

                    {/* Lower branch: Browser <-> PNG Card (solid, permanent) */}
                    <path
                      d="M 8 146 H 42 V 198 H 80"
                      stroke="#111111"
                      strokeWidth="2"
                    />
                    <path
                      d="M 74 193 L 82 198 L 74 203"
                      stroke="#111111"
                      strokeWidth="2"
                      strokeLinejoin="miter"
                    />
                    <path
                      d="M 14 141 L 6 146 L 14 151"
                      stroke="#111111"
                      strokeWidth="2"
                      strokeLinejoin="miter"
                    />
                  </svg>

                  {/* Right: Minimal Shortener (top) + Permanent PNG Card (bottom) */}
                  <div className="lacquer-arch-right">
                    <div className="lacquer-arch-card lacquer-arch-card-minimal">
                      <div className="lacquer-arch-head lacquer-arch-head-muted">
                        <span className="lacquer-arch-tag">SHORTENER</span>
                        <span className="lacquer-arch-badge">90日失効</span>
                      </div>
                      <div className="lacquer-arch-card-body">
                        <p className="lacquer-arch-card-title">
                          短縮URLの発行と転送のみ
                        </p>
                        <p className="lacquer-arch-card-note">
                          外部依存ゼロ・ユーザー情報なし
                        </p>
                      </div>
                    </div>

                    <div className="lacquer-arch-card lacquer-arch-card-permanent">
                      <div className="lacquer-arch-head lacquer-arch-head-light">
                        <span className="lacquer-arch-tag">PNG CARD</span>
                        <span className="lacquer-arch-badge lacquer-arch-badge-solid">
                          無期限
                        </span>
                      </div>
                      <div className="lacquer-arch-card-body">
                        <p className="lacquer-arch-card-title">
                          原本データとQRを画像に内蔵
                        </p>
                        <p className="lacquer-arch-card-note">
                          URL失効後もカード画像から復元
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <figcaption className="sr-only">
                編集・保存・楽曲検索・試聴・PNG復元をすべてブラウザ内で完結させ、サーバーは90日で自動失効する短縮URLの発行と転送だけに限定し、PNGカード自体に原本データを埋め込むことで保守コストを最小化する構成図。
              </figcaption>
            </figure>
          </section>

          <section className="lacquer-intro-author">
            <div className="lacquer-intro-author-card">
              <div className="lacquer-intro-author-header">
                <picture className="lacquer-intro-author-avatar-wrap">
                  <source type="image/webp" srcSet="/introduce/author.webp" />
                  <img
                    className="lacquer-intro-author-avatar"
                    src="/introduce/author.jpg"
                    alt=""
                    width={32}
                    height={32}
                    loading="lazy"
                    decoding="async"
                  />
                </picture>
                <p className="lacquer-intro-author-meta">
                  <span className="lacquer-intro-author-name">xxxxholica</span>
                  <span className="lacquer-intro-author-role">制作者</span>
                </p>
              </div>

              <p className="lacquer-intro-summary">
                自分の軸で好きな音を辿るほど、ジャンル名や曲単体ではそこに至る文脈まで届かなくなります。相手の軌跡が見えれば、何を勧めればいいかも分かるはず。曲だけでなく、ルーツと辿ってきた過程ごと共有し、誰かの軌跡に触れるために作りました。
              </p>
            </div>
          </section>
        </main>

        <footer className="lacquer-intro-footer">
          <a
            className="lacquer-intro-footer-link"
            href="https://hinata.works"
            target="_blank"
            rel="noopener noreferrer"
          >
            hinata.works
          </a>
          <a
            className="lacquer-intro-footer-icon-link"
            href="https://github.com/xxxxholica/lacquer"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub"
          >
            <GitHubIcon size={18} />
          </a>
        </footer>
      </div>
    </div>
  );
}
