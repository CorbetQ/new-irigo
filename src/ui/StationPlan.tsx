import { useCallback, useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as MapText } from 'react-native-svg';
import { meters, type Point, type Stop } from '../data/network';
import type { PlanFeature, PlanKind } from '../data/station-plan';
import { Type } from './components';
import { stroke, useColors } from './theme';

type Pixel = { x: number; y: number };
type Box = Pixel & { width: number; height: number };
type Drawing = PlanFeature & { pixels: Pixel[]; d: string };
type SignedStop = Stop & { direction: string };

const light = {
  paper: '#FFF4E4', block: '#EADBF0', park: '#E1EDCD', water: '#BFDCE8', street: '#FFFCF5', edge: '#C3A6C8',
  path: '#9977A6', rail: '#704264', railInset: '#FCE1D8', platform: '#BAA0D1', crossing: '#694F75',
};
const dark: typeof light = {
  paper: '#3A2D45', block: '#4F3A5D', park: '#3E5347', water: '#31556E', street: '#5E496A', edge: '#8E779D',
  path: '#BEA6D3', rail: '#F7AB98', railInset: '#563C52', platform: '#A784CA', crossing: '#E5CDE9',
};

function segment(point: Pixel, start: Pixel, end: Pixel) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const square = dx * dx + dy * dy;
  const t = square ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / square)) : 0;
  return { distance: Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy), angle: Math.atan2(dy, dx) * 180 / Math.PI };
}

function simplify(pixels: Pixel[], tolerance: number): Pixel[] {
  if (pixels.length <= 2) return pixels;
  const start = pixels[0];
  const end = pixels[pixels.length - 1];
  let farthest = tolerance;
  let index = 0;
  for (let i = 1; i < pixels.length - 1; i++) {
    const { distance } = segment(pixels[i], start, end);
    if (distance > farthest) { farthest = distance; index = i; }
  }
  if (!index) return [start, end];
  return [...simplify(pixels.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(pixels.slice(index), tolerance)];
}

function footprint(pixels: Pixel[]) {
  return Math.abs(pixels.reduce((sum, point, index) => {
    const next = pixels[(index + 1) % pixels.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0)) / 2;
}

function nearestSegment(drawing: Drawing, point: Pixel) {
  let closest = { distance: Infinity, angle: 0 };
  for (let i = 1; i < drawing.pixels.length; i++) {
    const next = segment(point, drawing.pixels[i - 1], drawing.pixels[i]);
    if (next.distance < closest.distance) closest = next;
  }
  return closest;
}

function canPlace(box: Box, width: number, height: number, occupied: Box[]) {
  const dx = box.width / 2;
  const dy = box.height / 2;
  return box.x - dx > 9 && box.x + dx < width - 9 && box.y - dy > 9 && box.y + dy < height - 31
    && !occupied.some((older) => Math.abs(older.x - box.x) < dx + older.width / 2 + 5 && Math.abs(older.y - box.y) < dy + older.height / 2 + 5);
}

function labelLines(text: string, limit: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && line.length + word.length + 1 > limit) { lines.push(line); line = ''; }
    line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

function drawFeatures(features: PlanFeature[], project: (point: Point) => Pixel, width: number, height: number) {
  return features.flatMap((feature) => {
    const projected = feature.points.map(project);
    if (!projected.some(({ x }) => x >= -20) || !projected.some(({ x }) => x <= width + 20)
      || !projected.some(({ y }) => y >= -20) || !projected.some(({ y }) => y <= height + 20)) return [];
    if (feature.kind === 'building' && footprint(projected) < 540) return [];
    const pixels = simplify(projected, feature.kind === 'building' ? 4.5 : feature.kind === 'trail' ? 3.2 : 1.8);
    if (feature.kind === 'trail' && pixels.length === 2 && Math.hypot(pixels[1].x - pixels[0].x, pixels[1].y - pixels[0].y) < 16) return [];
    const d = `M${pixels.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}${feature.area ? 'Z' : ''}`;
    return [{ ...feature, pixels, d }];
  });
}

export function StationPlan({ stops, selected, features, position }: {
  stops: SignedStop[]; selected: SignedStop; features: PlanFeature[]; position?: Point;
}) {
  const c = useColors();
  const colors = c.dark ? dark : light;
  const [{ width, height }, setSize] = useState({ width: 400, height: 420 });
  const scale = Math.max(.5, Math.min((width - 16) / 74, (height - 44) / 62));
  const centerX = width / 2;
  const centerY = height * .54;
  const project = useCallback(({ lon, lat }: Point) => ({
    x: centerX + (lon - selected.lon) * 111_195 * Math.cos(selected.lat * Math.PI / 180) * scale,
    y: centerY + (selected.lat - lat) * 111_195 * scale,
  }), [centerX, centerY, scale, selected.lat, selected.lon]);
  const drawings = useMemo(() => drawFeatures(features, project, width, height), [features, project, width, height]);
  const layer = (kind: PlanKind) => drawings.filter((shape) => shape.kind === kind);
  const streets = [...layer('street'), ...layer('avenue')];
  const center = { x: centerX, y: centerY };
  const platforms = layer('platform');
  const candidates = platforms.map((platform) => ({ platform, ...nearestSegment(platform, center) })).sort((a, b) => a.distance - b.distance);
  const first = candidates[0];
  const highlighted = first && first.distance <= scale * 7 && (candidates[1]?.distance ?? Infinity) - first.distance >= scale * 2
    ? first.platform.id : undefined;
  const occupied: Box[] = [{ x: 30, y: 35, width: 42, height: 52 }];
  const ordered = [selected, ...stops.filter((stop) => stop.id !== selected.id).sort((a, b) => meters(a, selected) - meters(b, selected))];
  const markers = ordered.map((stop) => {
    const active = stop.id === selected.id;
    const real = project(stop);
    const dx = real.x - centerX;
    const dy = real.y - centerY;
    const cutoff = Math.min(1, (centerX - 54) / Math.max(1, Math.abs(dx)), (Math.min(centerY, height - centerY) - 48) / Math.max(1, Math.abs(dy)));
    const outside = cutoff < 1;
    const point = outside ? { x: centerX + dx * cutoff, y: centerY + dy * cutoff } : real;
    const font = active ? 17 : 13;
    const extra = outside ? 30 : 22;
    const available = Math.min(width - 30, active ? 250 : 189);
    const lines = labelLines(stop.direction, Math.floor((available - extra) / (font * .58)));
    const boxWidth = Math.min(available, Math.max(active ? 125 : 64, ...lines.map((line) => line.length * font * .58 + extra)));
    const boxHeight = lines.length * (font + 2) + (active ? 17 : 10);
    const options = outside ? [[0, 0], [0, -20], [0, 19]] : active ? [[34, 49], [-34, 49], [0, -43]]
      : [[-34, -35], [0, 32], [34, -35], [0, -50], [-45, 37]];
    const clampX = (x: number) => Math.max(boxWidth / 2 + 11, Math.min(x, width - boxWidth / 2 - 11));
    const box = options.map(([x, y]) => ({ x: clampX(point.x + x), y: point.y + y, width: boxWidth, height: boxHeight }))
      .find((candidate) => canPlace(candidate, width, height, occupied));
    if (box) occupied.push(box);
    return { point, box, active, outside, lines, font, id: stop.id, angle: Math.atan2(dy, dx) * 180 / Math.PI };
  });
  const mainStreet = streets.filter(({ name }) => name).sort((a, b) => nearestSegment(a, center).distance - nearestSegment(b, center).distance)[0];
  const mainName = mainStreet?.name?.replace(/^Boulevard /, 'Bd ').replace(/^Avenue /, 'Av. ');
  const crossings: Pixel[] = [];
  const here = position ? project(position) : undefined;
  const scaleMeters = scale >= 3.5 ? 10 : 20;
  const scaleEnd = 25 + scaleMeters * scale;

  return <View style={[styles.shell, { backgroundColor: colors.paper, borderColor: c.border }]}
    onLayout={({ nativeEvent: { layout } }) => {
      if (layout.width > 0 && layout.height > 0) setSize((size) => (
        size.width === layout.width && size.height === layout.height ? size : { width: layout.width, height: layout.height }
      ));
    }}>
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} accessible accessibilityRole="image"
      accessibilityLabel={`Plan de ${selected.name}, quai direction ${selected.direction} mis en évidence`}>
      {layer('green').map(({ id, d }) => <Path key={id} d={d} fill={colors.park} />)}
      {layer('water').map(({ id, d, area }) => <Path key={id} d={d} fill={area ? colors.water : 'none'} stroke={colors.water} strokeWidth={12} />)}
      {layer('building').map(({ id, d }) => <Path key={id} d={d} fill={colors.block} stroke={colors.block} strokeWidth={3} strokeLinejoin="round" />)}
      {streets.map(({ id, d, kind, area }) => <Path key={`edge-${id}`} d={d} fill={area ? colors.edge : 'none'} stroke={colors.edge}
        strokeWidth={kind === 'avenue' ? 27 : 17} strokeLinecap="round" strokeLinejoin="round" />)}
      {streets.map(({ id, d, kind, area }) => <Path key={id} d={d} fill={area ? colors.street : 'none'} stroke={colors.street}
        strokeWidth={kind === 'avenue' ? 23 : 13} strokeLinecap="round" strokeLinejoin="round" />)}
      {layer('trail').map(({ id, d }) => <Path key={id} d={d} fill="none" stroke={colors.path} opacity={.63} strokeWidth={2.2} strokeDasharray="4 6" strokeLinecap="round" />)}
      {layer('rail').map(({ id, d }) => <G key={id}>
        <Path d={d} fill="none" stroke={colors.rail} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={d} fill="none" stroke={colors.railInset} strokeWidth={1.8} strokeDasharray="2 5" />
      </G>)}
      {layer('crossing').map(({ id, pixels: [point] }) => {
        if (crossings.some((prior) => Math.hypot(prior.x - point.x, prior.y - point.y) < 24)) return null;
        crossings.push(point);
        const track = streets.map((street) => nearestSegment(street, point)).sort((a, b) => a.distance - b.distance)[0];
        if (!track || track.distance > 14) return <Circle key={id} cx={point.x} cy={point.y} r={3.5} fill={colors.crossing} />;
        return <G key={id} rotation={track.angle} originX={point.x} originY={point.y}>
          <Rect x={point.x - 7} y={point.y - 11} width={14} height={22} rx={4} fill={colors.street} />
          {[-7, -3.5, 0, 3.5, 7].map((dy) => <Line key={dy} x1={point.x - 5} x2={point.x + 5} y1={point.y + dy} y2={point.y + dy}
            stroke={colors.crossing} strokeWidth={1.5} strokeLinecap="round" />)}
        </G>;
      })}
      {platforms.map(({ id, d, area }) => <G key={id}>
        <Path d={d} fill={area ? (id === highlighted ? c.lime : colors.platform) : 'none'} stroke={id === highlighted ? c.popInk : colors.platform}
          strokeWidth={id === highlighted ? 14 : 9} strokeLinecap="round" strokeLinejoin="round" />
        {id === highlighted ? <Path d={d} fill="none" stroke={c.lime} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" /> : null}
      </G>)}
      {layer('shelter').map(({ id, d, pixels }) => pixels.length > 1 ? <Path key={id} d={d} fill={colors.street} stroke={colors.rail} strokeWidth={1.7} />
        : <Rect key={id} x={pixels[0].x - 3} y={pixels[0].y - 3} width={6} height={6} rx={2} fill={colors.rail} />)}
      {here && here.x >= 9 && here.x <= width - 9 && here.y >= 9 && here.y <= height - 9 ? <G>
        <Circle cx={here.x} cy={here.y} r={12} fill="#2382D0" opacity={.22} />
        <Circle cx={here.x} cy={here.y} r={6} fill="#2382D0" stroke="#FFFFFF" strokeWidth={2} />
      </G> : null}
      {[...markers].reverse().map(({ id, point, box, active, outside, lines, font, angle }) => <G key={id}>
        {active ? <Circle cx={point.x} cy={point.y} r={22} fill={c.lime} opacity={.62} /> : null}
        {!outside && box ? <Line x1={point.x} y1={point.y} x2={box.x} y2={box.y} stroke={active ? c.popInk : c.primary} strokeWidth={active ? 4 : 2.5} /> : null}
        {!outside ? <Circle cx={point.x} cy={point.y} r={active ? 11 : 6.5} fill={active ? c.lime : c.surface}
          stroke={active ? c.popInk : c.primary} strokeWidth={active ? 4.5 : 3} /> : null}
        {box ? <G>
          <Rect x={box.x - box.width / 2} y={box.y - box.height / 2} width={box.width} height={box.height}
            rx={active ? 15 : 10} fill={active ? c.lime : c.surface} stroke={active ? c.popInk : c.primary} strokeWidth={active ? 3.8 : 2.2} />
          {lines.map((text, index) => <MapText key={index} x={box.x + (outside ? 8 : 0)}
            y={box.y + font / 3 + (index - (lines.length - 1) / 2) * (font + 2)} textAnchor="middle"
            fill={active ? c.popInk : c.ink} fontSize={font} fontWeight="800">{text}</MapText>)}
          {outside ? <G rotation={angle} originX={box.x - box.width / 2 + 13} originY={box.y}>
            <Path d={`M${box.x - box.width / 2 + 9},${box.y - 4}l8,4l-8,4z`} fill={c.primary} />
          </G> : null}
        </G> : null}
      </G>)}
      <G>
        <Rect x={12} y={13} width={34} height={44} rx={13} fill={c.surface} />
        <Path d="M29,21L35,34L29,31L23,34Z" fill={c.primary} />
        <MapText x={29} y={48} textAnchor="middle" fontSize={10} fontWeight="800" fill={c.ink}>N</MapText>
        {mainName ? <G>
          <Rect x={12} y={height - 61} width={Math.min(width - 24, mainName.length * 6.7 + 22)} height={25} rx={8} fill={c.surface} />
          <MapText x={21} y={height - 44} fontSize={12} fontWeight="800" fill={c.ink}>{mainName}</MapText>
        </G> : null}
        <Rect x={12} y={height - 32} width={scaleEnd - 6} height={23} rx={7} fill={c.surface} />
        <MapText x={(25 + scaleEnd) / 2} y={height - 20} textAnchor="middle" fontSize={10} fontWeight="800" fill={c.ink}>{`${scaleMeters} m`}</MapText>
        <Path d={`M25,${height - 18}v4H${scaleEnd}v-4`} fill="none" stroke={c.ink} strokeWidth={2} />
      </G>
    </Svg>
    <Type accessibilityRole="link" kind="caption" style={[styles.credits, { backgroundColor: c.surface }]}
      onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {})}>© OpenStreetMap</Type>
  </View>;
}

const styles = StyleSheet.create({
  shell: { flex: 1, minHeight: 160, marginHorizontal: 12, borderWidth: stroke.border, borderRadius: 22, overflow: 'hidden' },
  credits: { position: 'absolute', right: 7, bottom: 7, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 7 },
});
