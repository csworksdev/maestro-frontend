import { axiosConfig } from "@/axios/config";
import { createTicketSocket } from "./ticketSocket";
import { resolveWsBaseUrl } from "./wsUrl";

export const openTicketSocket = (url) =>
  createTicketSocket(axiosConfig, url, resolveWsBaseUrl());
