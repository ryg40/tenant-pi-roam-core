// Orders that each are carried out once: a page that lost its link sends the same order again and gets the first answer.

import { Refusal } from "./run.ts";

/** The most answers that are kept: the oldest goes for a new one. */
const KEPT_MAX = 200;

/** The orders of one kind, by their id. */
export class Once<Order extends { readonly id: string }, Answer> {
	readonly #same: (a: Order, b: Order) => boolean;
	readonly #done = new Map<string, { readonly order: Order; readonly answer: Promise<Answer> }>();

	/** `same` tells whether two orders ask for the same thing. */
	constructor(same: (a: Order, b: Order) => boolean) {
		this.#same = same;
	}

	/** The answer to `order`, which `act` carries out only when its id is new. */
	run(order: Order, act: () => Promise<Answer>): Promise<Answer> {
		const before = this.#done.get(order.id);
		if (before !== undefined) {
			if (this.#same(before.order, order)) return before.answer;
			return Promise.reject(new Refusal("other-order"));
		}
		const answer = act();
		this.#done.set(order.id, { order, answer });
		for (const oldest of this.#done.keys()) {
			if (this.#done.size <= KEPT_MAX) break;
			this.#done.delete(oldest);
		}
		return answer;
	}
}
