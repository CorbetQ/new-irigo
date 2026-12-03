import { useCallback, useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as MapText } from 'react-native-svg';
import type { Point, Stop } from '../data/network';
import { stationFrame, type PlanFeature, type PlanKind } from '../data/station-plan';
import { Type } from './components';
import { stroke, useColors } from './theme';

type ScreenPoint = { x: number; y: number };
type LabelBox = ScreenPoint & { width: number; height: number };

const layers: PlanKind[] = ['green', 'water', 'building', 'street', 'avenue', 'trail', 'rail', 'platform', 'shelter', 'crossing'];

function overlaps(a: LabelBox, b: LabelBox) {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + 5 && Math.abs(a.y - b.y) < (a.height + b.height) / 2 + 5;
}

function within({ x, y }: ScreenPoint, width: number, height: number, inset = 0) {
  return x >= inset && x <= width - inset && y >= inset && y <= height - inset;
}

export function StationPlan({ stops, selected, features, position }: {
  stops: Stop[]; selected: Stop; features: PlanFeature[]; position?: Point;
}) {
  const c = useColors();
  const [{ width, height }, setSize] = useState({ width: 400, height: 420 });
  const frame = useMemo(() => stationFrame(selected, stops), [selected, stops]);
  const scale = Math.max(.35, Math.min((width - 92) / (2 * frame.halfWidth), (height - 85) / (2 * frame.halfHeight)));
  const project = useCallback(({ lon, lat }: Point) => ({
    x: width / 2 + (lon - frame.center.lon) * frame.lonScale * scale,
    y: height / 2 + (frame.center.lat - lat) * 111_195 * scale,
  }), [frame, height, scale, width]);
  const palette = c.dark ? {
    ground: '#342643', building: '#493558', blockEdge: '#624D74', street: '#655173', roadEdge: '#8C719C',
    avenue: '#8A718C', park: '#364B40', water: '#2C4E61', path: '#BEA6D3', rail: '#F6AE98', platform: '#A27DCB',
  } : {
    ground: '#ECE3F4', building: '#D8C6E6', blockEdge: '#B8A1CD', street: '#FFF8F3', roadEdge: '#B6A1C8',
    avenue: '#FFF0D7', park: '#C6DDBA', water: '#A9D8E5', path: '#9A78B3', rail: '#895064', platform: '#AD88D9',
  };
  const edge: Record<PlanKind, { fill: string; width: number }> = {
    green: { fill: palette.park, width: 1 }, water: { fill: palette.water, width: 12 },
    building: { fill: palette.building, width: 1.2 }, street: { fill: palette.street, width: 7 },
    avenue: { fill: palette.avenue, width: 12 }, trail: { fill: palette.path, width: 2.2 },
    rail: { fill: palette.rail, width: 3.2 }, platform: { fill: palette.platform, width: 6 },
    shelter: { fill: palette.platform, width: 3 }, crossing: { fill: palette.street, width: 2 },
  };
  const visible = useMemo(() => features.map((feature) => ({ ...feature, pixels: feature.points.map(project) }))
    .filter(({ pixels }) => pixels.some(({ x }) => x >= -16) && pixels.some(({ x }) => x <= width + 16)
      && pixels.some(({ y }) => y >= -16) && pixels.some(({ y }) => y <= height + 16)), [features, project, width, height]);
  const occupied: LabelBox[] = [];
  const markers = [selected, ...stops.filter((stop) => stop.id !== selected.id)].map((stop) => {
    const active = stop.id === selected.id;
    const point = project(stop);
    const code = stop.code || stop.id;
    const text = active ? `Quai ${code}` : code;
    const boxWidth = Math.max(43, text.length * 7.7 + 16);
    const boxes = [[0, -30], [0, 30], [boxWidth / 2 + 20, 0], [-boxWidth / 2 - 20, 0], [45, 37], [-45, 37]]
      .map(([dx, dy]) => ({ x: point.x + dx, y: point.y + dy, width: boxWidth, height: 27 }));
    const box = boxes.find((candidate) => within(candidate, width, height, Math.max(candidate.width / 2, 20))
      && !occupied.some((earlier) => overlaps(candidate, earlier)));
    if (box) occupied.push(box);
    return { ...stop, point, text, box, active };
  });
  const streetLabels: { name: string; box: LabelBox; angle: number }[] = [];
  for (const { kind, name, pixels } of [...visible].reverse()) {
    if (!name || streetLabels.length >= 6 || (kind !== 'avenue' && kind !== 'street') || streetLabels.some((label) => label.name === name)) continue;
    for (let i = 1; i < pixels.length; i++) {
      const start = pixels[i - 1];
      const end = pixels[i];
      const box = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, width: name.length * 5.2, height: 16 };
      if (!within(box, width, height, 25) || !within(box, width, height, box.width / 2 + 5)
        || Math.hypot(end.x - start.x, end.y - start.y) < box.width - 18 || occupied.some((other) => overlaps(box, other))) continue;
      const angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI;
      streetLabels.push({ name, box, angle: ((angle + 270) % 180) - 90 });
      occupied.push(box);
      break;
    }
  }
  const here = position ? project(position) : undefined;
  const meters = scale * 50 > 105 ? 25 : 50;
  const scaleEnd = 16 + meters * scale;

  return <View style={[styles.shell, { backgroundColor: palette.ground, borderColor: c.border }]}
    onLayout={({ nativeEvent: { layout } }) => {
      if (layout.width > 0 && layout.height > 0) setSize((size) => (
        size.width === layout.width && size.height === layout.height ? size : { width: layout.width, height: layout.height }
      ));
    }}>
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} accessible accessibilityRole="image"
      accessibilityLabel={`Plan de ${selected.name}, quai ${selected.code || selected.id} mis en évidence`}>
      {layers.map((layer) => <G key={layer}>{visible.filter(({ kind }) => kind === layer).map(({ id, kind, pixels, area }) => {
        const { fill, width: lineWidth } = edge[kind];
        if (pixels.length === 1) return <Circle key={id} cx={pixels[0].x} cy={pixels[0].y} r={kind === 'shelter' ? 4 : 3.3}
          fill={fill} stroke={kind === 'crossing' ? palette.path : c.surface} strokeWidth={1.5} />;
        const d = `M${pixels.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}${area ? 'Z' : ''}`;
        const road = kind === 'street' || kind === 'avenue';
        return <G key={id}>
          {road && !area ? <Path d={d} fill="none" stroke={palette.roadEdge} strokeWidth={lineWidth + 2.6} strokeLinejoin="round" strokeLinecap="round" /> : null}
          <Path d={d} fill={area ? fill : 'none'} stroke={area ? palette.blockEdge : fill} strokeWidth={area ? 1.2 : lineWidth}
            strokeLinecap="round" strokeLinejoin="round" strokeDasharray={kind === 'trail' ? '3 4' : undefined} />
          {kind === 'rail' ? <Path d={d} fill="none" stroke={palette.ground} strokeWidth={1.2} strokeDasharray="3 4" /> : null}
        </G>;
      })}</G>)}
      {streetLabels.map(({ name, box, angle }) => <G key={name} rotation={angle} originX={box.x} originY={box.y}>
        <MapText x={box.x} y={box.y + 3.5} textAnchor="middle" fill={c.ink} fontSize={10} fontWeight="700">{name}</MapText>
      </G>)}
      {here && within(here, width, height, 10) ? <G>
        <Circle cx={here.x} cy={here.y} r={11} fill="#2382D0" opacity={.22} />
        <Circle cx={here.x} cy={here.y} r={5.5} fill="#2382D0" stroke="#FFFFFF" strokeWidth={2} />
      </G> : null}
      {[...markers].reverse().map(({ id, point, box, active, text }) => <G key={id}>
        {active ? <Circle cx={point.x} cy={point.y} r={18} fill={c.lime} opacity={.55} /> : null}
        {box ? <Line x1={point.x} y1={point.y} x2={box.x} y2={box.y} stroke={active ? c.popInk : c.primary} strokeWidth={2} /> : null}
        <Circle cx={point.x} cy={point.y} r={active ? 9 : 5} fill={active ? c.lime : c.surface}
          stroke={active ? c.popInk : c.primary} strokeWidth={active ? 3.5 : 2.5} />
        {box ? <G>
          <Rect x={box.x - box.width / 2} y={box.y - box.height / 2} width={box.width} height={box.height}
            rx={10} fill={active ? c.lime : c.surface} stroke={active ? c.popInk : c.primary} strokeWidth={active ? 3 : 1.8} />
          <MapText x={box.x} y={box.y + 4.5} textAnchor="middle" fill={active ? c.popInk : c.ink} fontSize={13} fontWeight="800">{text}</MapText>
        </G> : null}
      </G>)}
      <G>
        <Rect x={12} y={13} width={29} height={45} rx={10} fill={c.surface} />
        <Path d="M26.5,20L32,34L26.5,30L21,34Z" fill={c.primary} />
        <MapText x={26.5} y={49} textAnchor="middle" fontSize={11} fontWeight="800" fill={c.ink}>N</MapText>
        <Rect x={9} y={height - 30} width={scaleEnd - 2} height={24} rx={7} fill={c.surface} />
        <MapText x={(16 + scaleEnd) / 2} y={height - 17} textAnchor="middle" fontSize={10} fontWeight="800" fill={c.ink}>{`${meters} m`}</MapText>
        <Path d={`M16,${height - 16}v5H${scaleEnd}v-5`} fill="none" stroke={c.ink} strokeWidth={1.8} />
      </G>
    </Svg>
    <Type accessibilityRole="link" kind="caption" style={[styles.credits, { backgroundColor: c.surface }]}
      onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {})}>© OpenStreetMap</Type>
  </View>;
}

const styles = StyleSheet.create({
  shell: { flex: 1, minHeight: 160, marginHorizontal: 12, borderWidth: stroke.border, borderRadius: 22, overflow: 'hidden' },
  credits: { position: 'absolute', right: 7, bottom: 6, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 7 },
});
