"use client";

import {
  useGetConversationsQuery,
  useGetConversationMessagesQuery,
  useSendMessageMutation,
  useGetAuthUserQuery,
  useGetApplicationsQuery,
  useGetTenantLeasesQuery,
  useStartPropertyConversationMutation,
} from "@/state/api";
import { useState, useRef, useEffect, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Send, MessageSquare, ArrowLeft, Plus, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";

const MessagesContent = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const { data: conversations = [], isLoading } = useGetConversationsQuery();
  const [selectedConvId, setSelectedConvId] = useState<number | null>(null);
  const searchParams = useSearchParams();
  const initialConvParam = searchParams.get("conversation");

  // Auto-select conversation from query string (set by "Message Agent" flow)
  useEffect(() => {
    if (initialConvParam) {
      const id = Number(initialConvParam);
      if (!Number.isNaN(id) && id > 0) setSelectedConvId(id);
    }
  }, [initialConvParam]);

  const { data: messages = [] } = useGetConversationMessagesQuery(selectedConvId!, {
    skip: !selectedConvId,
    pollingInterval: 5000,
  });
  const [sendMessage] = useSendMessageMutation();
  const [newMessage, setNewMessage] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const cognitoId = authUser?.cognitoInfo?.userId;
  const userRole = (authUser?.userRole as string) || "";
  const isTenant = userRole === "tenant";

  // New conversation picker state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [startConversation, { isLoading: isStarting }] =
    useStartPropertyConversationMutation();

  // Fetch tenant's applications/leases to derive contactable managers
  const { data: tenantApplications = [] } = useGetApplicationsQuery(
    { userId: cognitoId, userType: "tenant" },
    { skip: !isTenant || !cognitoId }
  );
  const { data: tenantLeases = [] } = useGetTenantLeasesQuery(undefined, {
    skip: !isTenant || !cognitoId,
  });

  // Build a unique list of {propertyId, propertyName, managerName} eligible to message
  const eligibleContacts = useMemo(() => {
    if (!isTenant) return [];
    const seen = new Set<number>();
    const list: {
      propertyId: number;
      propertyName: string;
      managerName: string;
    }[] = [];

    const addEntry = (
      propertyId: number | undefined,
      propertyName: string | undefined,
      managerName: string | undefined
    ) => {
      if (!propertyId || seen.has(propertyId)) return;
      seen.add(propertyId);
      list.push({
        propertyId,
        propertyName: propertyName || "Property",
        managerName: managerName || "Agent",
      });
    };

    (tenantApplications as any[]).forEach((app) =>
      addEntry(app?.property?.id, app?.property?.name, app?.property?.manager?.name)
    );
    (tenantLeases as any[]).forEach((lease) =>
      addEntry(
        lease?.property?.id,
        lease?.property?.name,
        lease?.property?.manager?.name
      )
    );

    return list;
  }, [isTenant, tenantApplications, tenantLeases]);

  const handlePickContact = async (propertyId: number) => {
    try {
      const result = await startConversation({ propertyId }).unwrap();
      setSelectedConvId(result.conversationId);
      setPickerOpen(false);
    } catch (err: any) {
      toast.error(err?.data?.message || "Could not start conversation");
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async () => {
    if (!newMessage.trim() || !selectedConvId) return;
    const conv = conversations.find((c: any) => c.id === selectedConvId);
    if (!conv) return;

    await sendMessage({
      receiverCognitoId: conv.otherParticipantId,
      content: newMessage,
      propertyId: conv.propertyId || undefined,
    });
    setNewMessage("");
  };

  const selectedConv = conversations.find((c: any) => c.id === selectedConvId);

  if (isLoading) return (
    <div className="flex items-center justify-center h-[calc(100vh-64px)]">
      <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="flex h-[calc(100vh-64px)]">
      {/* Conversations List */}
      <div className={`w-full md:w-80 border-r border-border/50 flex flex-col bg-card ${selectedConvId ? "hidden md:flex" : "flex"}`}>
        <div className="p-5 border-b border-border/50 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-bold text-lg text-foreground">Messages</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{conversations.length} conversations</p>
          </div>
          {isTenant && eligibleContacts.length > 0 && (
            <Button
              size="sm"
              className="bg-primary-700 hover:bg-primary-800 text-white rounded-xl h-8 px-3 flex-shrink-0"
              onClick={() => setPickerOpen(true)}
            >
              <Plus className="w-4 h-4 mr-1" />
              New
            </Button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquare className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No conversations yet</p>
            </div>
          ) : (
            conversations.map((conv: any) => (
              <div
                key={conv.id}
                className={`p-4 cursor-pointer hover:bg-muted border-b border-muted transition-colors ${
                  selectedConvId === conv.id ? "bg-primary-50 dark:bg-primary-950/40 border-l-2 border-l-primary-700" : ""
                }`}
                onClick={() => setSelectedConvId(conv.id)}
              >
                <div className="flex items-start gap-3">
                  <Avatar className="h-10 w-10 flex-shrink-0">
                    <AvatarFallback className="bg-primary-100 text-primary-700 text-sm font-semibold">
                      {conv.otherParticipantName?.charAt(0)?.toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between items-center">
                      <p className="font-medium text-sm text-foreground truncate">{conv.otherParticipantName}</p>
                      {conv.unreadCount > 0 && (
                        <span className="bg-primary-700 text-white text-[10px] rounded-full w-5 h-5 flex items-center justify-center flex-shrink-0 ml-2">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                    {conv.property && (
                      <p className="text-xs text-primary-600 truncate">{conv.property.name}</p>
                    )}
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {conv.lastMessage || "No messages yet"}
                    </p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Messages Panel */}
      <div className={`flex-1 flex flex-col bg-muted ${selectedConvId ? "flex" : "hidden md:flex"}`}>
        {!selectedConvId ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <MessageSquare className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground text-sm">Select a conversation</p>
            </div>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="px-5 py-4 border-b border-border/50 bg-card flex items-center gap-3">
              <button
                className="md:hidden p-1.5 hover:bg-muted rounded-xl transition-colors"
                onClick={() => setSelectedConvId(null)}
              >
                <ArrowLeft className="w-5 h-5 text-muted-foreground" />
              </button>
              <Avatar className="h-9 w-9">
                <AvatarFallback className="bg-primary-100 text-primary-700 text-sm font-semibold">
                  {selectedConv?.otherParticipantName?.charAt(0)?.toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="font-semibold text-foreground text-sm">{selectedConv?.otherParticipantName}</p>
                {selectedConv?.property && (
                  <p className="text-xs text-muted-foreground">Re: {selectedConv.property.name}</p>
                )}
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {messages.map((msg: any) => {
                const isMine = msg.senderCognitoId === cognitoId;
                return (
                  <div key={msg.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[80%] sm:max-w-[65%] rounded-2xl px-4 py-2.5 ${
                        isMine
                          ? "bg-primary-700 text-white rounded-br-md"
                          : "bg-card text-foreground border border-border/50 rounded-bl-md shadow-sm"
                      }`}
                    >
                      <p className="text-sm leading-relaxed">{msg.content}</p>
                      <p className={`text-[10px] mt-1 ${isMine ? "text-primary-200" : "text-muted-foreground"}`}>
                        {new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="p-4 bg-card border-t border-border/50">
              <div className="flex gap-2">
                <Input
                  placeholder="Type a message..."
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSend()}
                  className="rounded-xl border-border/50 focus:border-primary-300"
                />
                <Button
                  onClick={handleSend}
                  disabled={!newMessage.trim()}
                  className="bg-primary-700 text-white rounded-xl hover:bg-primary-800 px-4"
                >
                  <Send className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* New Message Picker */}
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Start a new conversation</DialogTitle>
            <DialogDescription>
              Choose a property to message its agent. You can only message agents from properties you&apos;ve applied to or are leasing.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[400px] overflow-y-auto -mx-2">
            {eligibleContacts.length === 0 ? (
              <div className="px-2 py-8 text-center text-sm text-muted-foreground">
                No eligible contacts. Apply to a property to start messaging its agent.
              </div>
            ) : (
              <div className="space-y-1">
                {eligibleContacts.map((c) => (
                  <button
                    key={c.propertyId}
                    onClick={() => handlePickContact(c.propertyId)}
                    disabled={isStarting}
                    className="w-full text-left px-3 py-3 rounded-xl hover:bg-muted transition-colors disabled:opacity-50 flex items-center gap-3"
                  >
                    <Avatar className="h-10 w-10 flex-shrink-0">
                      <AvatarFallback className="bg-primary-100 text-primary-700 text-sm font-semibold">
                        {c.managerName.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm text-foreground truncate">{c.managerName}</p>
                      <div className="flex items-center gap-1 mt-0.5">
                        <Building2 className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                        <p className="text-xs text-muted-foreground truncate">{c.propertyName}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const MessagesPage = () => (
  <Suspense fallback={
    <div className="flex items-center justify-center h-[calc(100vh-64px)]">
      <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
    </div>
  }>
    <MessagesContent />
  </Suspense>
);

export default MessagesPage;
