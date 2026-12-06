import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearOrderAccessCookie,
  orderAccessCookieName,
  readOrderAccessCookie,
  setOrderAccessCookies,
} from '../utils/orderAccessCookie.js';

const orderNumber = 'RM20261201ABCDEF012345';
const anotherOrderNumber = 'RM202612019876543210AB';
const priorNodeEnv = process.env.NODE_ENV;
after(() => {
  if (priorNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = priorNodeEnv;
});

describe('short-lived order access cookies', () => {
  it('uses separate scoped cookie names so tabs can recover different orders', () => {
    const firstName = orderAccessCookieName(orderNumber, 'order');
    const secondName = orderAccessCookieName(anotherOrderNumber, 'order');
    const request = {
      headers: {
        cookie: `${firstName}=first-token; ${secondName}=second-token; unrelated=value`,
      },
    };
    assert.equal(readOrderAccessCookie(request, orderNumber), 'first-token');
    assert.equal(readOrderAccessCookie(request, anotherOrderNumber), 'second-token');
    assert.equal(
      readOrderAccessCookie({ headers: { cookie: `${firstName}=first-token` } }, anotherOrderNumber),
      undefined
    );
    assert.equal(readOrderAccessCookie(request, orderNumber, 'payment'), undefined);
    assert.equal(orderAccessCookieName('../other', 'order'), null);
    assert.equal(
      readOrderAccessCookie(request, anotherOrderNumber),
      'second-token'
    );
    assert.equal(
      readOrderAccessCookie({ headers: { cookie: `${firstName}=attacker; ${firstName}=valid` } }, orderNumber),
      undefined
    );
  });

  it('sets HttpOnly cookies with restricted paths and the existing order token expiry', () => {
    process.env.NODE_ENV = 'test';
    const calls = [];
    const response = { cookie: (...args) => calls.push(args) };
    const expiresAt = new Date(10_000);
    assert.equal(setOrderAccessCookies(response, orderNumber, 'short-token', expiresAt, 4_000), true);
    assert.equal(calls.length, 2);
    assert.deepEqual(
      calls.map(([name, value, options]) => ({
        name,
        value,
        path: options.path,
        httpOnly: options.httpOnly,
        secure: options.secure,
        sameSite: options.sameSite,
        maxAge: options.maxAge,
      })),
      [
        {
          name: orderAccessCookieName(orderNumber, 'order'),
          value: 'short-token',
          path: '/api/orders',
          httpOnly: true,
          secure: false,
          sameSite: 'lax',
          maxAge: 6_000,
        },
        {
          name: orderAccessCookieName(orderNumber, 'payment'),
          value: 'short-token',
          path: '/api/payments',
          httpOnly: true,
          secure: false,
          sameSite: 'lax',
          maxAge: 6_000,
        },
      ]
    );
  });

  it('requires secure cross-site cookies in production and refuses expired cookies', () => {
    process.env.NODE_ENV = 'production';
    const calls = [];
    const response = { cookie: (...args) => calls.push(args) };
    assert.equal(setOrderAccessCookies(response, orderNumber, 'short-token', new Date(20_000), 1_000), true);
    assert.equal(calls.every(([, , options]) => options.secure && options.sameSite === 'none'), true);
    assert.equal(setOrderAccessCookies(response, orderNumber, 'short-token', new Date(1_000), 2_000), false);
  });

  it('clears only the payment-scoped cookie using matching security attributes', () => {
    process.env.NODE_ENV = 'production';
    const calls = [];
    const response = { clearCookie: (...args) => calls.push(args) };
    assert.equal(clearOrderAccessCookie(response, orderNumber, 'payment'), true);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], [
      orderAccessCookieName(orderNumber, 'payment'),
      { httpOnly: true, secure: true, sameSite: 'none', path: '/api/payments' },
    ]);
    assert.equal(clearOrderAccessCookie(response, '../invalid', 'payment'), false);
  });
});
