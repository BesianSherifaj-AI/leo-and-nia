// Capture listeners must make this decision before processing the event.
export const observerEvent = event => Boolean(event?.target?.closest?.('#observer,.observer-master'))
