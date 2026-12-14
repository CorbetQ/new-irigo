import { useReducedMotion } from './motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map as NativeMap, type CameraRef, type MapRef, type StyleSpecification } from '@maplibre/maplibre-react-native';
import type { FeatureCollection, LineString, Point as GeoPoint } from 'geojson';
import type { Point, Stop } from '../data/network';
import { mapStyleFor } from '../data/offline-map';
import { stroke, useColors } from './theme';
import { Chip, Type } from './components';

type MapLine = { id: string; path: Point[]; color: string; width?: number; opacity?: number; dashed?: boolean };
type Frame = { center: Point; zoom: number };
type Vehicle = Point & { id: string; color?: string };
type MapPlace = Point & { id: string; label: string };
const credits = '© OpenStreetMap · OpenFreeMap';
const emptyStyle = (color: string): StyleSpecification => ({
  version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': color } }],
});

export function TransitMap({
  center, zoom = 13, height = 265, fill = false, bottomInset = 0, networkOverview = false, focusedStopId, stops = [], routes = [], vehicles = [], places = [], position,
  frame, bounds, journeyEnds, recenter = 0, reducedMotion = false, onStop, onPlace, onPan, onPin, onVehicle, offlineStyle, maxZoom = 19,
}: {
  center: Point; zoom?: number; height?: number; fill?: boolean; bottomInset?: number; networkOverview?: boolean; focusedStopId?: string; stops?: Stop[]; routes?: MapLine[]; vehicles?: Vehicle[];
  frame?: Frame; recenter?: number; reducedMotion?: boolean; position?: Point; places?: MapPlace[];
  bounds?: [number, number, number, number]; journeyEnds?: [Point, Point];
  offlineStyle?: string; maxZoom?: number;
  onStop?: (id: string) => void; onPlace?: (id: string) => void; onPan?: (point: Point) => void; onPin?: (point: Point) => void;
  onVehicle?: (id: string) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion() || reducedMotion;
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const browsing = useRef(false);
  const [unavailable, setUnavailable] = useState(false);
  const baseStyle = useMemo(() => emptyStyle(c.map), [c.map]);
  const stopFeatures = useMemo<FeatureCollection<GeoPoint>>(() => ({
    type: 'FeatureCollection', features: stops.map((stop) => ({
      type: 'Feature', id: stop.id, properties: { id: stop.id, name: stop.name, focused: stop.id === focusedStopId },
      geometry: { type: 'Point', coordinates: [stop.lon, stop.lat] },
    })),
  }), [stops, focusedStopId]);
  const routeFeatures = useMemo<FeatureCollection<LineString>>(() => ({
    type: 'FeatureCollection', features: routes.filter((line) => line.path.length >= 2).map((line) => ({
      type: 'Feature', id: line.id, properties: { color: line.color, width: line.width ?? stroke.route, opacity: line.opacity ?? .96, dashed: !!line.dashed },
      geometry: { type: 'LineString', coordinates: line.path.map((point) => [point.lon, point.lat]) },
    })),
  }), [routes]);
  const vehicleFeatures = useMemo<FeatureCollection<GeoPoint>>(() => ({
    type: 'FeatureCollection', features: vehicles.map((vehicle) => ({
      type: 'Feature', id: vehicle.id, properties: { id: vehicle.id, color: vehicle.color ?? c.accent },
      geometry: { type: 'Point', coordinates: [vehicle.lon, vehicle.lat] },
    })),
  }), [vehicles, c.accent]);
  const positionFeature = useMemo<FeatureCollection<GeoPoint>>(() => ({
    type: 'FeatureCollection', features: position ? [{
      type: 'Feature', geometry: { type: 'Point', coordinates: [position.lon, position.lat] }, properties: {},
    }] : [],
  }), [position]);
  const placeFeatures = useMemo<FeatureCollection<GeoPoint>>(() => ({
    type: 'FeatureCollection', features: places.map(({ id, lat, lon, label }) => ({
      type: 'Feature', id, properties: { id, label }, geometry: { type: 'Point', coordinates: [lon, lat] },
    })),
  }), [places]);
  const endpointFeatures = useMemo<FeatureCollection<GeoPoint>>(() => ({
    type: 'FeatureCollection', features: (journeyEnds ?? []).map(({ lon, lat }, index) => ({
      type: 'Feature', properties: { color: index === 0 ? c.lime : c.coral },
      geometry: { type: 'Point', coordinates: [lon, lat] },
    })),
  }), [journeyEnds, c.lime, c.coral]);

  const view = frame?.center ?? center;
  const zoomLevel = frame?.zoom ?? zoom;
  const padding = { top: 38, right: 36, bottom: 42 + bottomInset, left: 36 };
  const focus = useCallback(() => {
    if (browsing.current) return;
    const duration = reduce ? 0 : 470;
    if (bounds) camera.current?.fitBounds(bounds, { padding: { top: 38, right: 36, bottom: 42 + bottomInset, left: 36 }, duration });
    else camera.current?.easeTo({ center: [view.lon, view.lat], duration, zoom: zoomLevel });
  }, [view.lat, view.lon, zoomLevel, reduce, bounds, bottomInset]);

  useEffect(() => { browsing.current = false; }, [recenter]);
  useEffect(() => { focus(); }, [focus, recenter]);

  return <View style={[styles.shell, fill ? styles.fill : { height }, { backgroundColor: c.map, borderColor: c.border }]}>
    <NativeMap
      ref={map}
      style={StyleSheet.absoluteFill}
      mapStyle={unavailable ? baseStyle : offlineStyle ?? mapStyleFor(c.dark)}
      logo={false} attribution={false} scaleBar={false}
      onDidFailLoadingMap={() => setUnavailable(true)}
      onDidFinishLoadingMap={focus}
      onLongPress={onPin ? ({ nativeEvent: { lngLat: [lon, lat] } }) => onPin({ lat, lon }) : undefined}
      onRegionDidChange={frame || bounds || onPan ? (event) => {
        if (event.nativeEvent.userInteraction) browsing.current = true;
        if (onPan) void map.current?.getCenter().then(([lon, lat]) => onPan({ lon, lat })).catch(() => {});
      } : undefined}
    >
      <Camera ref={camera} initialViewState={bounds ? { bounds, padding } : { center: [view.lon, view.lat], zoom: zoomLevel }} minZoom={offlineStyle ? 8 : 9} maxZoom={maxZoom} />
      <GeoJSONSource id="network-lines" data={routeFeatures}>
        <Layer type="line" id="network-casing" filter={['==', ['get', 'dashed'], false]} paint={{ 'line-width': ['+', ['get', 'width'], 4], 'line-color': c.surface, 'line-opacity': ['get', 'opacity'] }} layout={{ 'line-join': 'round', 'line-cap': 'round' }} />
        <Layer type="line" id="network-path" filter={['==', ['get', 'dashed'], false]} paint={{ 'line-width': ['get', 'width'], 'line-color': ['get', 'color'], 'line-opacity': ['get', 'opacity'] }} layout={{ 'line-join': 'round', 'line-cap': 'round' }} />
        <Layer type="line" id="walking-path" filter={['==', ['get', 'dashed'], true]} paint={{
          'line-width': ['get', 'width'], 'line-color': ['get', 'color'], 'line-dasharray': [1, 1.4],
        }} layout={{ 'line-join': 'round', 'line-cap': 'round' }} />
      </GeoJSONSource>
      <GeoJSONSource id="network-stops" data={stopFeatures} onPress={onStop ? (event) => {
        const id = event.nativeEvent.features[0]?.properties?.id;
        if (typeof id === 'string') onStop(id);
      } : undefined}>
        <Layer id="stop-points" type="circle" minzoom={networkOverview ? 12 : 0} paint={networkOverview ? {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 1.8, 15, 4, 17, 6],
          'circle-color': c.surface, 'circle-stroke-color': c.primary, 'circle-stroke-width': 1.8,
        } : {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 15, 5, 17, 7],
          'circle-color': c.surface, 'circle-stroke-color': c.primary, 'circle-stroke-width': 2.8,
        }} />
        <Layer id="focused-stop" type="circle" filter={['==', ['get', 'focused'], true]}
          paint={{ 'circle-radius': 9, 'circle-color': c.action, 'circle-stroke-color': c.actionInk, 'circle-stroke-width': 3 }} />
      </GeoJSONSource>
      <GeoJSONSource id="network-vehicles" data={vehicleFeatures} onPress={onVehicle ? (event) => {
        const id = event.nativeEvent.features[0]?.properties?.id;
        if (typeof id === 'string') onVehicle(id);
      } : undefined}>
        <Layer id="vehicle-points" type="circle" paint={{
          'circle-radius': 7, 'circle-color': ['get', 'color'], 'circle-stroke-color': c.ink, 'circle-stroke-width': 2,
        }} />
      </GeoJSONSource>
      <GeoJSONSource id="saved-places" data={placeFeatures} onPress={onPlace ? (event) => {
        const id = event.nativeEvent.features[0]?.properties?.id;
        if (typeof id === 'string') onPlace(id);
      } : undefined}>
        <Layer id="saved-places-halo" type="circle" paint={{ 'circle-radius': 14, 'circle-color': c.primary, 'circle-opacity': .24 }} />
        <Layer id="saved-places-pin" type="circle" paint={{ 'circle-radius': 9, 'circle-color': c.lime, 'circle-stroke-width': 3, 'circle-stroke-color': c.popInk }} />
      </GeoJSONSource>
      <GeoJSONSource id="my-place" data={positionFeature}>
        <Layer id="location-point" type="circle" paint={{ 'circle-radius': 7, 'circle-color': '#145CC2', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 }} />
      </GeoJSONSource>
      {journeyEnds ? <GeoJSONSource id="journey-ends" data={endpointFeatures}>
        <Layer id="journey-endpoints" type="circle" paint={{
          'circle-radius': 8, 'circle-color': ['get', 'color'], 'circle-stroke-width': 3, 'circle-stroke-color': c.popInk,
        }} />
      </GeoJSONSource> : null}
    </NativeMap>
    {unavailable ? <View style={styles.status}><Chip>Fond de carte indisponible</Chip></View> : null}
    <Type accessibilityRole="link" kind="caption" onPress={() => void Linking.openURL('https://openfreemap.org/').catch(() => {})}
      style={[styles.credits, { bottom: bottomInset, backgroundColor: c.surface }]}>{credits}</Type>
  </View>;
}

const styles = StyleSheet.create({
  shell: { borderWidth: stroke.border, overflow: 'hidden', borderRadius: 22 },
  fill: { flex: 1, borderWidth: 0, borderRadius: 0 },
  status: { position: 'absolute', top: 10, left: 10 },
  credits: { position: 'absolute', right: 0, bottom: 0, paddingHorizontal: 7, paddingVertical: 3, borderTopLeftRadius: 8 },
});
