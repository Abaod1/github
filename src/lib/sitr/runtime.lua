local band, bor, bxor, bnot, lshift, rshift = bit32.band, bit32.bor, bit32.bxor, bit32.bnot, bit32.lshift, bit32.rshift

local function mask32(n)
  return n % 4294967296
end

local function rotr(x, n)
  x = mask32(x)
  return bor(rshift(x, n), lshift(x, 32 - n))
end

local KHEX = "428a2f9871374491b5c0fbcfe9b5dba53956c25b59f111f1923f82a4ab1c5ed5d807aa9812835b01243185be550c7dc372be5d7480deb1fe9bdc06a7c19bf174e49b69c1efbe47860fc19dc6240ca1cc2de92c6f4a7484aa5cb0a9dc76f988da983e5152a831c66db00327c8bf597fc7c6e00bf3d5a7914706ca63511429296727b70a852e1b21384d2c6dfc53380d13650a7354766a0abb81c2c92e92722c85a2bfe8a1a81a664bc24b8b70c76c51a3d192e819d6990624f40e3585106aa07019a4c1161e376c082748774c34b0bcb5391c0cb34ed8aa4a5b9cca4f682e6ff3748f82ee78a5636f84c878148cc7020890befffaa4506cebbef9a3f7c67178f2"
local K = {}
for i = 1, 64 do
  K[i] = tonumber(KHEX:sub((i - 1) * 8 + 1, i * 8), 16)
end

local function sha256(msg)
  local bitlen = #msg * 8
  msg = msg .. string.char(0x80)
  while (#msg % 64) ~= 56 do
    msg = msg .. string.char(0)
  end
  local hi = math.floor(bitlen / 4294967296)
  local lo = bitlen % 4294967296
  msg = msg
    .. string.char(
      band(rshift(hi, 24), 0xff),
      band(rshift(hi, 16), 0xff),
      band(rshift(hi, 8), 0xff),
      band(hi, 0xff),
      band(rshift(lo, 24), 0xff),
      band(rshift(lo, 16), 0xff),
      band(rshift(lo, 8), 0xff),
      band(lo, 0xff)
    )

  local h0, h1, h2, h3 = 0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a
  local h4, h5, h6, h7 = 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19

  for chunk = 1, #msg, 64 do
    local w = {}
    for i = 0, 15 do
      local j = chunk + i * 4
      local a, b, c, d = msg:byte(j, j + 3)
      w[i] = bor(lshift(a, 24), lshift(b, 16), lshift(c, 8), d)
    end
    for i = 16, 63 do
      local x = w[i - 15]
      local y = w[i - 2]
      local s0 = bxor(rotr(x, 7), rotr(x, 18), rshift(x, 3))
      local s1 = bxor(rotr(y, 17), rotr(y, 19), rshift(y, 10))
      w[i] = mask32((w[i - 16] + s0 + w[i - 7] + s1))
    end
    local a, b, c, d, e, f, g, h = h0, h1, h2, h3, h4, h5, h6, h7
    for i = 0, 63 do
      local s1 = bxor(rotr(e, 6), rotr(e, 11), rotr(e, 25))
      local ch = bxor(band(e, f), band(bnot(e), g))
      local t1 = mask32(h + s1 + ch + K[i + 1] + w[i])
      local s0 = bxor(rotr(a, 2), rotr(a, 13), rotr(a, 22))
      local maj = bxor(band(a, b), band(a, c), band(b, c))
      local t2 = mask32(s0 + maj)
      h = g
      g = f
      f = e
      e = mask32(d + t1)
      d = c
      c = b
      b = a
      a = mask32(t1 + t2)
    end
    h0 = mask32(h0 + a)
    h1 = mask32(h1 + b)
    h2 = mask32(h2 + c)
    h3 = mask32(h3 + d)
    h4 = mask32(h4 + e)
    h5 = mask32(h5 + f)
    h6 = mask32(h6 + g)
    h7 = mask32(h7 + h)
  end

  local function pack(n)
    n = mask32(n)
    return string.char(band(rshift(n, 24), 0xff), band(rshift(n, 16), 0xff), band(rshift(n, 8), 0xff), band(n, 0xff))
  end
  return pack(h0) .. pack(h1) .. pack(h2) .. pack(h3) .. pack(h4) .. pack(h5) .. pack(h6) .. pack(h7)
end

local B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local B64I = {}
for i = 1, #B64 do
  B64I[B64:sub(i, i)] = i - 1
end

local function b64dec(data)
  data = (data or ""):gsub("%s", "")
  if data == "" then
    return ""
  end
  local out = {}
  local n = 0
  local acc = 0
  local bits = 0
  for i = 1, #data do
    local ch = data:sub(i, i)
    if ch ~= "=" then
      local v = B64I[ch]
      if v == nil then
        return nil
      end
      acc = (acc * 64 + v) % 4294967296
      bits = bits + 6
      if bits >= 8 then
        bits = bits - 8
        n = n + 1
        out[n] = string.char(band(rshift(acc, bits), 0xff))
      end
    end
  end
  return table.concat(out)
end

local function xor_stream(key, nonce, data)
  local out = {}
  local i = 1
  local total = #data
  local counter = 0
  while i <= total do
    local ctr = string.char(
      band(rshift(counter, 24), 0xff),
      band(rshift(counter, 16), 0xff),
      band(rshift(counter, 8), 0xff),
      band(counter, 0xff)
    )
    local block = sha256(key .. nonce .. ctr)
    for b = 1, 32 do
      if i > total then
        break
      end
      out[i] = string.char(bxor(data:byte(i), block:byte(b)))
      i = i + 1
    end
    counter = counter + 1
  end
  return table.concat(out)
end

local function unseal(key, b64)
  local raw = b64dec(b64)
  if not raw or #raw < 17 then
    error("رد ناقص")
  end
  local plain = xor_stream(key, raw:sub(1, 16), raw:sub(17))
  if #plain < 9 then
    error("رد ناقص")
  end
  local mac = plain:sub(1, 8)
  local body = plain:sub(9)
  if sha256(body):sub(1, 8) ~= mac then
    error("الختم ما طابق")
  end
  return body
end
