import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map as NativeMap, ViewAnnotation, type CameraRef, type MapRef, type StyleSpecification } from '@maplibre/maplibre-react-native';
import type { FeatureCollection, LineString, Point as GeoPoint } from 'geojson';
import type { Point, Stop } from '../data/network';
import { useColors } from './theme';
import { Chip, Type } from './components';

type MapLine = { id: string; path: Point[]; color: string; width?: number; opacity?: number };
type Marker = Point & { id: string; label: string; selected?: boolean };
type Frame = { center: Point; zoom: number };
type Vehicle = Point & { id: string };
const credits = '© OpenStreetMap · OpenFreeMap';
const emptyStyle = (color: string): StyleSpecification => ({
  version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': color } }],
});

export function TransitMap({
  center, zoom = 13, height = 265, fill = false, stops = [], routes = [], markers = [], vehicles = [], position,
  frame, recenter = 0, reducedMotion = false, onStop, onPan,
}: {
  center: Point; zoom?: number; height?: number; fill?: boolean; stops?: Stop[]; routes?: MapLine[]; markers?: Marker[]; vehicles?: Vehicle[];
  frame?: Frame; recenter?: number; reducedMotion?: boolean; position?: Point; onStop?: (id: string) => void; onPan?: (point: Point) => void;
}) {
  const c = useColors();
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const browsing = useRef(false);
  const [unavailable, setUnavailable] = useState(false);
  const baseStyle = useMemo(() => emptyStyle(c.map), [c.map]);
  const stopFeatures = useMemo<FeatureCollection<GeoPoint>>(() => ({
    type: 'FeatureCollection', features: stops.map((stop) => ({
      type: 'Feature', id: stop.id, properties: { id: stop.id, name: stop.name },
      geometry: { type: 'Point', coordinates: [stop.lon, stop.lat] },
    })),
  }), [stops]);
  const routeFeatures = useMemo<FeatureCollection<LineString>>(() => ({
    type: 'FeatureCollection', features: routes.filter((line) => line.path.length >= 2).map((line) => ({
      type: 'Feature', id: line.id, properties: { color: line.color, width: line.width ?? 4, opacity: line.opacity ?? .96 },
      geometry: { type: 'LineString', coordinates: line.path.map((point) => [point.lon, point.lat]) },
    })),
  }), [routes]);
  const vehicleFeatures = useMemo<FeatureCollection<GeoPoint>>(() => ({
    type: 'FeatureCollection', features: vehicles.map((vehicle) => ({
      type: 'Feature', id: vehicle.id, properties: {},
      geometry: { type: 'Point', coordinates: [vehicle.lon, vehicle.lat] },
    })),
  }), [vehicles]);
  const positionFeature = useMemo<FeatureCollection<GeoPoint>>(() => ({
    type: 'FeatureCollection', features: position ? [{
      type: 'Feature', geometry: { type: 'Point', coordinates: [position.lon, position.lat] }, properties: {},
    }] : [],
  }), [position]);

  const view = frame?.center ?? center;
  const zoomLevel = frame?.zoom ?? zoom;
  const focus = useCallback(() => {
    if (browsing.current) return;
    camera.current?.easeTo({ center: [view.lon, view.lat], duration: reducedMotion ? 0 : 470, zoom: zoomLevel });
  }, [view.lat, view.lon, zoomLevel, reducedMotion]);

  useEffect(() => { browsing.current = false; }, [recenter]);
  useEffect(() => { focus(); }, [focus, recenter]);

  return <View style={[styles.shell, fill ? styles.fill : { height }, { backgroundColor: c.map, borderColor: c.border }]}>
    <NativeMap
      ref={map}
      style={StyleSheet.absoluteFill}
      mapStyle={unavailable ? baseStyle : `https://tiles.openfreemap.org/styles/${c.dark ? 'dark' : 'liberty'}`}
      logo={false} attribution={false} scaleBar={false}
      onDidFailLoadingMap={() => setUnavailable(true)}
      onDidFinishLoadingMap={focus}
      onRegionDidChange={frame || onPan ? (event) => {
        if (frame && event.nativeEvent.userInteraction) browsing.current = true;
        if (onPan) void map.current?.getCenter().then(([lon, lat]) => onPan({ lon, lat })).catch(() => {});
      } : undefined}
    >
      <Camera ref={camera} initialViewState={{ center: [view.lon, view.lat], zoom: zoomLevel }} minZoom={9} maxZoom={19} />
      <GeoJSONSource id="network-lines" data={routeFeatures}>
        <Layer type="line" id="network-casing" paint={{ 'line-width': ['+', ['get', 'width'], 3], 'line-color': c.surface, 'line-opacity': ['get', 'opacity'] }} layout={{ 'line-join': 'round', 'line-cap': 'round' }} />
        <Layer type="line" id="network-path" paint={{ 'line-width': ['get', 'width'], 'line-color': ['get', 'color'], 'line-opacity': ['get', 'opacity'] }} layout={{ 'line-join': 'round', 'line-cap': 'round' }} />
      </GeoJSONSource>
      <GeoJSONSource id="network-stops" data={stopFeatures} onPress={onStop ? (event) => {
        const id = event.nativeEvent.features[0]?.properties?.id;
        if (typeof id === 'string') onStop(id);
      } : undefined}>
        <Layer id="stop-points" type="circle" paint={{
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 15, 5, 17, 7],
          'circle-color': c.surface, 'circle-stroke-color': c.primary, 'circle-stroke-width': 2,
        }} />
      </GeoJSONSource>
      <GeoJSONSource id="network-vehicles" data={vehicleFeatures}>
        <Layer id="vehicle-points" type="circle" paint={{
          'circle-radius': 5, 'circle-color': c.accent, 'circle-stroke-color': '#503318', 'circle-stroke-width': 1.5,
        }} />
      </GeoJSONSource>
      <GeoJSONSource id="my-place" data={positionFeature}>
        <Layer id="location-point" type="circle" paint={{ 'circle-radius': 7, 'circle-color': '#145CC2', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 }} />
      </GeoJSONSource>
      {markers.map((marker) => <ViewAnnotation key={marker.id} id={`platform-${marker.id}`} lngLat={[marker.lon, marker.lat]}>
        <View collapsable={false} style={[styles.marker, {
          backgroundColor: marker.selected ? c.lime : c.surface, borderColor: marker.selected ? c.popInk : c.primary,
          borderWidth: marker.selected ? 3 : 1,
        }]}>
          <Type kind="caption" style={marker.selected ? { color: c.popInk } : undefined}>{marker.label}</Type>
        </View>
      </ViewAnnotation>)}
    </NativeMap>
    {unavailable ? <View style={styles.status}><Chip>Fond de carte indisponible</Chip></View> : null}
    <Type accessibilityRole="link" kind="caption" onPress={() => void Linking.openURL('https://openfreemap.org/').catch(() => {})}
      style={[styles.credits, { backgroundColor: c.surface }]}>{credits}</Type>
  </View>;
}

const styles = StyleSheet.create({
  shell: { borderWidth: 1, overflow: 'hidden', borderRadius: 22 },
  fill: { flex: 1, borderWidth: 0, borderRadius: 0 },
  marker: { minWidth: 36, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 10, alignItems: 'center' },
  status: { position: 'absolute', top: 10, left: 10 },
  credits: { position: 'absolute', right: 0, bottom: 0, paddingHorizontal: 7, paddingVertical: 3, borderTopLeftRadius: 8 },
});
