import { isValidElement, type ReactElement } from 'react';

export function* elements<Props extends { children?: unknown }>(
  value: unknown,
): Generator<ReactElement<Props>> {
  if (Array.isArray(value)) {
    for (const child of value) yield* elements<Props>(child);
  } else if (isValidElement<Props>(value)) {
    yield value;
    yield* elements<Props>(value.props.children);
  }
}
