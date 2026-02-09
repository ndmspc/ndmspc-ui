import { useLayoutEffect } from "react";
import { brokerManagerGet } from "@ndmspc/ndmvr";
import { map } from 'rxjs/operators';

const defaultCallback = (_data: unknown) => {};


const useNdmspcWebsocket = (callback: ((data: any) => void) | null = null, extra: any = null) => {

  useLayoutEffect(() => {
    const sub = brokerManagerGet()
      .getSubject()
      .pipe(map((data) => {
        return [data, extra];
      }))
      .subscribe({
        next: (processedData: any) => {
          if (callback) {
            callback(processedData);
            return;
          }
          defaultCallback(processedData);
        },
        error: () => {},
        complete: () => {}
      });

    return () => {
      sub.unsubscribe();
    };
  }, []);

  return null;
};
export default useNdmspcWebsocket;
