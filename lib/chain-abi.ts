import { parseAbi } from "viem";

/**
 * The slice of ERC-20 that xCEPT uses, shared by the server (the naira
 * route's transfer, balance reads, checking wallet payments) and the browser
 * (the customer's wallet sends `transfer`).
 */
export const erc20Abi = parseAbi([
  "function transfer(address to, uint256 amount) returns (bool)",
  "function balanceOf(address owner) view returns (uint256)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);
