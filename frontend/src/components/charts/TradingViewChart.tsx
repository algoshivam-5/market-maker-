import { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import type { PricePoint } from "../../types/market";
import { formatMoney, formatVolume } from "../../utils/format";

export type TVChartMode = "candles" | "area" | "line";

interface TradingViewChartProps {
  symbol: string;
  points: PricePoint[];
  currency: string;
  chartMode: TVChartMode;
  showVolume: boolean;
  showSma20: boolean;
  showSma50: boolean;
  showRsi: boolean;
}

interface CrosshairSnapshot {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma_20?: number | null;
  sma_50?: number | null;
  rsi_14?: number | null;
}

function toChartTime(rawDate: string, idx: number): Time {
  // Daily format YYYY-MM-DD works natively as BusinessDay string
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return rawDate as Time;
  }
  // Date + HH:MM or HH:MM intraday -> convert to UTC seconds
  const parsed = Date.parse(rawDate.includes("T") ? rawDate : rawDate.replace(" ", "T") + "Z");
  if (!Number.isNaN(parsed)) {
    return Math.floor(parsed / 1000) as UTCTimestamp;
  }
  // Fallback strictly increasing synthetic timestamps for HH:MM demo points
  const base = Math.floor(Date.UTC(2026, 11, 11, 9, 15, 0) / 1000);
  return (base + idx * 900) as UTCTimestamp;
}

export function TradingViewChart({
  symbol,
  points,
  currency,
  chartMode,
  showVolume,
  showSma20,
  showSma50,
  showRsi,
}: TradingViewChartProps) {
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const rsiContainerRef = useRef<HTMLDivElement | null>(null);

  const normalizedData = useMemo(() => {
    const seen = new Set<string | number>();
    const out: { time: Time; sortKey: number; raw: PricePoint }[] = [];
    points.forEach((pt, idx) => {
      const t = toChartTime(pt.date, idx);
      const key = typeof t === "string" ? t : Number(t);
      if (seen.has(key)) return;
      seen.add(key);
      const sortKey =
        typeof t === "string"
          ? Date.parse(`${t}T00:00:00Z`) || idx
          : Number(t);
      out.push({ time: t, sortKey, raw: pt });
    });
    out.sort((a, b) => a.sortKey - b.sortKey);
    return out.map(({ time, raw }) => ({ time, raw }));
  }, [points]);

  const hasRsiData = useMemo(
    () => normalizedData.some(({ raw }) => raw.rsi_14 != null),
    [normalizedData]
  );

  const latestPoint = normalizedData[normalizedData.length - 1]?.raw;
  const [hovered, setHovered] = useState<CrosshairSnapshot | null>(null);

  useEffect(() => {
    setHovered(null);
  }, [symbol, points]);

  useEffect(() => {
    const container = mainContainerRef.current;
    if (!container || normalizedData.length === 0) return;

    const mainChart: IChartApi = createChart(container, {
      width: container.clientWidth || 640,
      height: showRsi && hasRsiData ? 340 : 430,
      layout: {
        background: { type: ColorType.Solid, color: "#131722" },
        textColor: "#787B86",
        fontFamily: "'Inter', sans-serif",
      },
      grid: {
        vertLines: { color: "#1E222D" },
        horzLines: { color: "#1E222D" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "#434651",
          width: 1,
          labelBackgroundColor: "#2962FF",
        },
        horzLine: {
          color: "#434651",
          width: 1,
          labelBackgroundColor: "#2962FF",
        },
      },
      rightPriceScale: {
        borderColor: "#2A2E39",
        scaleMargins: {
          top: 0.1,
          bottom: showVolume ? 0.22 : 0.08,
        },
      },
      timeScale: {
        borderColor: "#2A2E39",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const lookupByTime = new Map<string | number, PricePoint>();
    normalizedData.forEach(({ time, raw }) => {
      const k = typeof time === "string" ? time : Number(time);
      lookupByTime.set(k, raw);
    });

    if (chartMode === "candles") {
      const candleSeries = mainChart.addCandlestickSeries({
        upColor: "#089981",
        downColor: "#F23645",
        borderVisible: false,
        wickUpColor: "#089981",
        wickDownColor: "#F23645",
      });
      candleSeries.setData(
        normalizedData.map(({ time, raw }) => ({
          time,
          open: raw.open,
          high: raw.high,
          low: raw.low,
          close: raw.close,
        }))
      );
    } else if (chartMode === "area") {
      const areaSeries = mainChart.addAreaSeries({
        lineColor: "#2962FF",
        topColor: "rgba(41, 98, 255, 0.35)",
        bottomColor: "rgba(41, 98, 255, 0.02)",
        lineWidth: 2,
      });
      areaSeries.setData(
        normalizedData.map(({ time, raw }) => ({
          time,
          value: raw.close,
        }))
      );
    } else {
      const lineSeries = mainChart.addLineSeries({
        color: "#2962FF",
        lineWidth: 2,
      });
      lineSeries.setData(
        normalizedData.map(({ time, raw }) => ({
          time,
          value: raw.close,
        }))
      );
    }

    if (showVolume) {
      const volSeries = mainChart.addHistogramSeries({
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: {
          top: 0.82,
          bottom: 0,
        },
      });
      volSeries.setData(
        normalizedData.map(({ time, raw }) => ({
          time,
          value: raw.volume,
          color:
            raw.close >= raw.open
              ? "rgba(8, 153, 129, 0.38)"
              : "rgba(242, 54, 69, 0.38)",
        }))
      );
    }

    if (showSma20) {
      const sma20Series = mainChart.addLineSeries({
        color: "#F59E0B",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      sma20Series.setData(
        normalizedData
          .filter(({ raw }) => raw.sma_20 != null)
          .map(({ time, raw }) => ({ time, value: Number(raw.sma_20) }))
      );
    }

    if (showSma50) {
      const sma50Series = mainChart.addLineSeries({
        color: "#06B6D4",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      sma50Series.setData(
        normalizedData
          .filter(({ raw }) => raw.sma_50 != null)
          .map(({ time, raw }) => ({ time, value: Number(raw.sma_50) }))
      );
    }

    mainChart.timeScale().fitContent();

    mainChart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHovered(null);
        return;
      }
      const key = typeof param.time === "string" ? param.time : Number(param.time);
      const pt = lookupByTime.get(key);
      if (pt) {
        setHovered({
          date: pt.date,
          open: pt.open,
          high: pt.high,
          low: pt.low,
          close: pt.close,
          volume: pt.volume,
          sma_20: pt.sma_20,
          sma_50: pt.sma_50,
          rsi_14: pt.rsi_14,
        });
      }
    });

    // Optional synchronized RSI(14) pane
    let rsiChart: IChartApi | null = null;
    const rsiContainer = rsiContainerRef.current;
    const rsiPoints = normalizedData
      .filter(({ raw }) => raw.rsi_14 != null)
      .map(({ time, raw }) => ({ time, value: Number(raw.rsi_14) }));

    if (showRsi && hasRsiData && rsiContainer && rsiPoints.length > 0) {
      rsiChart = createChart(rsiContainer, {
        width: rsiContainer.clientWidth || 640,
        height: 115,
        layout: {
          background: { type: ColorType.Solid, color: "#131722" },
          textColor: "#787B86",
          fontFamily: "'Inter', sans-serif",
        },
        grid: {
          vertLines: { color: "#1E222D" },
          horzLines: { color: "#1E222D" },
        },
        rightPriceScale: {
          borderColor: "#2A2E39",
        },
        timeScale: {
          borderColor: "#2A2E39",
          visible: true,
        },
      });

      const rsiSeries = rsiChart.addLineSeries({
        color: "#A855F7",
        lineWidth: 2,
      });
      rsiSeries.setData(rsiPoints);

      rsiSeries.createPriceLine({
        price: 70,
        color: "rgba(242, 54, 69, 0.55)",
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: "70",
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: "rgba(8, 153, 129, 0.55)",
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: "30",
      });

      rsiChart.timeScale().fitContent();

      mainChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (range && rsiChart) {
          rsiChart.timeScale().setVisibleLogicalRange(range);
        }
      });
    }

    const resizeObserver = new ResizeObserver(() => {
      if (mainContainerRef.current) {
        mainChart.applyOptions({ width: mainContainerRef.current.clientWidth });
      }
      if (rsiChart && rsiContainerRef.current) {
        rsiChart.applyOptions({ width: rsiContainerRef.current.clientWidth });
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      mainChart.remove();
      if (rsiChart) rsiChart.remove();
    };
  }, [
    normalizedData,
    hasRsiData,
    chartMode,
    showVolume,
    showSma20,
    showSma50,
    showRsi,
  ]);

  const activeBar = hovered ?? latestPoint;
  const barPositive = activeBar ? activeBar.close >= activeBar.open : true;

  if (normalizedData.length === 0) {
    return (
      <div className="flex h-80 items-center justify-center bg-[#131722] text-xs text-[#787B86]">
        No OHLCV price bars available for {symbol}.
      </div>
    );
  }

  return (
    <div className="relative bg-[#131722]">
      {/* TradingView-style OHLCV + Indicator Floating Readout */}
      {activeBar && (
        <div className="pointer-events-none relative z-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#2A2E39]/70 bg-[#131722]/90 px-3 py-1.5 font-mono text-[11px]">
          <span className="font-sans font-bold text-[#D1D4DC]">{symbol}</span>
          <span className="text-[#787B86]">{activeBar.date}</span>
          <span>
            <span className="text-[#787B86]">O </span>
            <span className={barPositive ? "text-[#089981]" : "text-[#F23645]"}>
              {formatMoney(activeBar.open, currency)}
            </span>
          </span>
          <span>
            <span className="text-[#787B86]">H </span>
            <span className={barPositive ? "text-[#089981]" : "text-[#F23645]"}>
              {formatMoney(activeBar.high, currency)}
            </span>
          </span>
          <span>
            <span className="text-[#787B86]">L </span>
            <span className={barPositive ? "text-[#089981]" : "text-[#F23645]"}>
              {formatMoney(activeBar.low, currency)}
            </span>
          </span>
          <span>
            <span className="text-[#787B86]">C </span>
            <span className={barPositive ? "text-[#089981]" : "text-[#F23645]"}>
              {formatMoney(activeBar.close, currency)}
            </span>
          </span>
          <span>
            <span className="text-[#787B86]">Vol </span>
            <span className="text-[#D1D4DC]">{formatVolume(activeBar.volume)}</span>
          </span>
          {showSma20 && activeBar.sma_20 != null && (
            <span className="text-[#F59E0B]">
              SMA20 {activeBar.sma_20.toFixed(2)}
            </span>
          )}
          {showSma50 && activeBar.sma_50 != null && (
            <span className="text-[#06B6D4]">
              SMA50 {activeBar.sma_50.toFixed(2)}
            </span>
          )}
          {showRsi && activeBar.rsi_14 != null && (
            <span className="text-[#A855F7]">
              RSI14 {activeBar.rsi_14.toFixed(2)}
            </span>
          )}
        </div>
      )}

      {/* Main Candlestick / Area / Line + Volume Canvas */}
      <div ref={mainContainerRef} className="w-full" />

      {/* Synchronized RSI (14) Sub-Pane */}
      {showRsi && hasRsiData && (
        <div className="border-t border-[#2A2E39]">
          <div className="bg-[#131722] px-3 py-1 font-mono text-[10px] text-[#A855F7]">
            RSI (14) — Overbought 70 / Oversold 30
          </div>
          <div ref={rsiContainerRef} className="w-full" />
        </div>
      )}
      {showRsi && !hasRsiData && (
        <div className="border-t border-[#2A2E39] bg-[#131722] px-3 py-2 font-mono text-[10px] text-[#787B86]">
          RSI (14) requires 15+ bars — select 1M, 3M, 6M, or 1Y timeframe to view RSI sub-pane.
        </div>
      )}
    </div>
  );
}
