import { useEffect, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import * as THREE from "three";
import { filter } from "rxjs";
// @ts-ignore
import {HistogramJsrootClass, histogramSubjectGet, THnPainter} from "@ndmspc/ndmvr";

interface HistogramViewerProps {
  id: string;
  position?: [number, number, number];
}

interface JsrootInstance {
  buildPromise: Promise<void>;
  getHistogramMesh: () => THREE.Object3D;
  updateHistogram: (histo: any) => void;
  remove: () => void;
}

interface PainterInstance {
  mesh: THREE.Object3D;
  wireframe: { wireframe: THREE.Object3D };
  limits: { position: THREE.Vector3; scale: THREE.Vector3 };
  updateHistogram: (histo: any) => void;
  remove?: () => void;
}



function unwrapHistogramObj(obj: any): any {
  if (!obj) return obj;
  if (obj._typename === "TList" && Array.isArray(obj.arr) && obj.arr.length > 0) {
    return obj.arr[0];
  }
  return obj;
}

function safeRemove(instance: any) {
  if (!instance) return;
  try {
    instance.remove?.();
  } catch {}
}

export default function HistogramViewer({ id, position = [0, 0, 0] }: HistogramViewerProps) {
  const { camera } = useThree();

  const jsrootHistogram = useRef<JsrootInstance | null>(null);
  const nestedHistogram = useRef<PainterInstance | null>(null);

  const [jsrootMesh, setJsrootMesh]     = useState<THREE.Object3D | null>(null);
  const [jsrootError, setJsrootError]   = useState<any>(null);
  const [nestedMesh, setNestedMesh]     = useState<THREE.Object3D | null>(null);
  const [wireframeObj, setWireframeObj] = useState<THREE.Object3D | null>(null);


  const disposeThree = (obj: any) => {
    if (!obj) return;
    const disposeOne = (o: any) => {
      o.geometry?.dispose?.();
      if (Array.isArray(o.material)) o.material.forEach((m: any) => m?.dispose?.());
      else o.material?.dispose?.();
    };
    disposeOne(obj);
    obj.traverse?.(disposeOne);
  };

  useEffect(() => {

    const histoSub = histogramSubjectGet()
      .getStream(id)
      .pipe(filter((e: any) => e?.id === id))
      .subscribe({
        next: (histo: any) => {

          try {
            if (histo?.opts?.render === "jsroot") {

              safeRemove(nestedHistogram.current);
              nestedHistogram.current = null;
              setNestedMesh(null);
              setWireframeObj(null);
              setJsrootError(null);

              const rawObj = unwrapHistogramObj(histo.obj);

              if (jsrootHistogram.current) {
                jsrootHistogram.current.updateHistogram(rawObj);
              } else {
                jsrootHistogram.current = new HistogramJsrootClass(id, rawObj, camera);
              }

              const jsroot = jsrootHistogram.current!;
              jsroot.buildPromise
                .then(() => {
                  setJsrootMesh(jsroot.getHistogramMesh() as any);
                })
                .catch((e: any) => {
                  setJsrootError(e);
                });

            } else {

              safeRemove(jsrootHistogram.current);
              jsrootHistogram.current = null;
              if (jsrootMesh) disposeThree(jsrootMesh);
              setJsrootMesh(null);

              if (nestedHistogram.current) {
                nestedHistogram.current.updateHistogram(histo);
              } else {
                // Defensive: only construct if histo and histo.obj are defined
                if (histo && histo.obj) {
                  const painter = new THnPainter(histo, id, histo?.opts);
                  nestedHistogram.current = painter;
                  setNestedMesh(() => painter.mesh);
                  setWireframeObj(() => painter.wireframe?.wireframe ?? null);
                } else {
                  console.warn("THnPainter: histo or histo.obj is undefined", histo);
                }
              }
            }
          } catch (e) { /* empty */ }
        },
        error: () => {},
        complete: () => {},
      });

    return () => {
      histoSub.unsubscribe();
      safeRemove(jsrootHistogram.current);
      jsrootHistogram.current = null;
      safeRemove(nestedHistogram.current);
      nestedHistogram.current = null;
    };
  }, [id]);

  useEffect(() => {
  }, [jsrootMesh, nestedMesh, wireframeObj, jsrootError]);

  return (
    <group position={position}>
      {jsrootError && (
        <Text position={[0, 0, 0]} fontSize={0.3} color="red">
          Cannot render: {id}
        </Text>
      )}
      {jsrootMesh && <primitive object={jsrootMesh} />}
      {nestedMesh && <primitive object={nestedMesh} />}
      {wireframeObj && <primitive object={wireframeObj} />}
    </group>
  );
}
